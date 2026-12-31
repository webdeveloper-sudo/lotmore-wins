import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { AdminDeletionFeedbackItem, AdminDeletionFeedbackSummary } from '@lotmorewins/types';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { handleRouteError, validationError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * GET /api/admin/partners/deletion-feedback?page&limit — partners who deleted their account and the
 * reasons they gave, newest first, with reason counts. No personal details are stored here.
 */
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req, 'partners');
    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return validationError(parsed.error);
    const { page, limit } = parsed.data;

    const since = new Date(Date.now() - 30 * 86_400_000);
    const [total, last30Days, rows, reasonRows] = await Promise.all([
      prisma.partnerDeletionFeedback.count(),
      prisma.partnerDeletionFeedback.count({ where: { createdAt: { gte: since } } }),
      prisma.partnerDeletionFeedback.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.$queryRaw<{ reason: string; count: bigint }[]>`
        SELECT reason, COUNT(*) AS count FROM partner_deletion_feedback, unnest(reasons) AS reason GROUP BY reason`,
    ]);

    const data: AdminDeletionFeedbackItem[] = rows.map((r) => ({
      id: r.id,
      partnerCode: r.partnerCode,
      reasons: r.reasons,
      comment: r.comment,
      source: r.source === 'WEB' ? 'WEB' : 'APP',
      balancePoints: r.balancePoints.toNumber(),
      joinedAt: r.joinedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
    const summary: AdminDeletionFeedbackSummary = {
      total,
      last30Days,
      reasonCounts: Object.fromEntries(reasonRows.map((r) => [r.reason, Number(r.count)])),
    };
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return NextResponse.json({
      success: true,
      data,
      summary,
      meta: { page, limit, total, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return handleRouteError(error, 'GET /api/admin/partners/deletion-feedback');
  }
}

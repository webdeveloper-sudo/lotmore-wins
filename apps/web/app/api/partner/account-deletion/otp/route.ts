import { NextRequest } from 'next/server';
import { partnerLoginOtpRequestSchema } from '@lotmorewins/validation';
import type { PartnerLoginOtpResponse } from '@lotmorewins/types';
import prisma from '@/lib/prisma';
import { sendPartnerOtp } from '@/lib/partner-otp';
import { fail, handleRouteError, ok, readJson, validationError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';
// Sending retries temporary SMTP failures, which can take several seconds.
export const maxDuration = 30;

/**
 * POST /api/partner/account-deletion/otp — website delete page, step 1 (no session). Sends a
 * 6-digit code to the account's registered contact, on the channel set in Super Admin Settings,
 * exactly as sign-in does. A suspended account can still delete itself; a deleted one is gone.
 */
export async function POST(req: NextRequest) {
  try {
    const parsed = partnerLoginOtpRequestSchema.safeParse(await readJson(req));
    if (!parsed.success) return validationError(parsed.error);
    const { kind, value } = parsed.data.identifier;

    const partner = await prisma.partner.findUnique({ where: kind === 'email' ? { email: value } : { mobile: value } });
    if (!partner || partner.deletedAt) {
      return fail(
        404,
        `No partner account uses this ${kind === 'email' ? 'email address' : 'mobile number'}. Check it and try again.`,
        'PARTNER_NOT_FOUND'
      );
    }

    const sent: PartnerLoginOtpResponse = await sendPartnerOtp(partner, 'delete');
    return ok(sent, 200, `Code sent via ${sent.mode === 'whatsapp' ? 'WhatsApp' : 'email'}`);
  } catch (error) {
    return handleRouteError(error, 'POST /api/partner/account-deletion/otp');
  }
}

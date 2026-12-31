import { NextRequest } from 'next/server';
import { paginationQuerySchema } from '@lotmorewins/validation';
import { requireLivePartnerId } from '@/lib/partner-account-deletion';
import { getPartnerRegistrationReferrals } from '@/lib/registration-referrals';
import { handleRouteError, ok, validationError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

/** GET /api/partner/registration-referrals?page=&limit= — totals and history of partners who registered using this partner's code. */
export async function GET(req: NextRequest) {
  try {
    const partnerId = await requireLivePartnerId(req);
    const parsed = paginationQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return validationError(parsed.error);
    return ok(await getPartnerRegistrationReferrals(partnerId, parsed.data.page, parsed.data.limit));
  } catch (error) {
    return handleRouteError(error, 'GET /api/partner/registration-referrals');
  }
}

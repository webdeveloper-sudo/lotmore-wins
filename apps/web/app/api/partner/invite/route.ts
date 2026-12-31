import { NextRequest } from 'next/server';
import { requireLivePartnerId } from '@/lib/partner-account-deletion';
import { partnerInvite } from '@/lib/invites';
import { handleRouteError, ok } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

/** GET /api/partner/invite — the partner's own permanent invite link. */
export async function GET(req: NextRequest) {
  try {
    return ok(await partnerInvite((await requireLivePartnerId(req))));
  } catch (error) {
    return handleRouteError(error, 'GET /api/partner/invite');
  }
}

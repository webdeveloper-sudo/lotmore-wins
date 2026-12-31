import { NextRequest } from 'next/server';
import { partnerDeleteAccountSchema } from '@lotmorewins/validation';
import { deletePartnerAccount, requireLivePartnerId } from '@/lib/partner-account-deletion';
import { handleRouteError, ok, readJson, validationError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

/**
 * POST /api/partner/account-deletion — the signed-in partner deletes their own account from the
 * Partner App (App Store guideline 5.1.1(v)). Body: { confirm: "DELETE", reasons?, comment? }.
 * The session proves who they are; the typed DELETE and the app's confirm step prevent accidents.
 * Personal details are erased at once and the account can never be signed in to or reactivated.
 */
export async function POST(req: NextRequest) {
  try {
    const partnerId = await requireLivePartnerId(req);
    const parsed = partnerDeleteAccountSchema.safeParse(await readJson(req));
    if (!parsed.success) return validationError(parsed.error);
    const result = await deletePartnerAccount(partnerId, parsed.data, 'APP');
    return ok(result, 200, 'Your account has been deleted');
  } catch (error) {
    return handleRouteError(error, 'POST /api/partner/account-deletion');
  }
}

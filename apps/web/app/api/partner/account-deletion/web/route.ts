import { NextRequest } from 'next/server';
import { partnerWebDeleteAccountSchema } from '@lotmorewins/validation';
import prisma from '@/lib/prisma';
import { HttpError } from '@/lib/auth';
import { consumePartnerOtp } from '@/lib/partner-otp';
import { deletePartnerAccount } from '@/lib/partner-account-deletion';
import { assertLoginAllowed, clientIp, recordLoginFailure } from '@/lib/login-rate-limit';
import { fail, handleRouteError, ok, readJson, validationError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

/**
 * POST /api/partner/account-deletion/web — website delete page, step 2 (no session). The registered
 * mobile or email, the code from step 1 and the typed DELETE delete the account, exactly as the
 * Partner App does. Wrong codes count towards the same lockout as sign-in.
 */
export async function POST(req: NextRequest) {
  try {
    const parsed = partnerWebDeleteAccountSchema.safeParse(await readJson(req));
    if (!parsed.success) return validationError(parsed.error);
    const { identifier, otp, reasons, comment } = parsed.data;
    const ip = clientIp(req);
    await assertLoginAllowed('partner', identifier.value, ip);

    const partner = await prisma.partner.findUnique({
      where: identifier.kind === 'email' ? { email: identifier.value } : { mobile: identifier.value },
    });
    if (!partner || partner.deletedAt) {
      await recordLoginFailure('partner', identifier.value, ip);
      return fail(400, 'This code is not valid. Please request a new one.', 'OTP_INVALID');
    }
    try {
      await consumePartnerOtp(partner.id, 'delete', otp);
    } catch (error) {
      if (error instanceof HttpError && error.code === 'OTP_INVALID') await recordLoginFailure('partner', identifier.value, ip);
      throw error;
    }

    const result = await deletePartnerAccount(partner.id, { reasons, comment }, 'WEB');
    return ok(result, 200, 'Your account has been deleted');
  } catch (error) {
    return handleRouteError(error, 'POST /api/partner/account-deletion/web');
  }
}

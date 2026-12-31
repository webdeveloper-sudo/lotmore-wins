import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import type { NextRequest } from 'next/server';
import type { Partner } from '@prisma/client';
import type { PartnerDeleteAccountResult } from '@lotmorewins/types';
import type { PartnerDeletionReason } from '@lotmorewins/validation';
import prisma from './prisma';
import { HttpError, requirePartnerId } from './auth';
import { availablePoints, lockWallet } from './points';
import { reviewLoginOtp } from './partner-otp';
import { activeQrInclude } from './partners';

/**
 * Partner account deletion, at the partner's own request (App Store guideline 5.1.1(v); Google Play
 * data deletion). Two ways in, one result:
 * - the Partner App (signed in): POST /api/partner/account-deletion;
 * - the website's delete page (not signed in): a code sent to the registered contact, then
 *   POST /api/partner/account-deletion/web.
 *
 * The account is closed in place rather than removed, so bills, points and payouts stay correct
 * for the outlets and the accounts:
 * - every personal detail is erased (name, mobile, email, address, birthday, photo, UPI ID);
 * - mobile and email get placeholders (both columns are required and unique), so the same mobile
 *   and email can register again as a brand-new partner;
 * - the password becomes unusable, status SUSPENDED, deletedAt set: no sign-in, no reactivation;
 * - both QR codes are revoked, so no outlet can bill on them;
 * - push devices, notifications, referral shares and pending codes are removed;
 * - a referred-customer record linked to the partner is unlinked and anonymised.
 * Whatever is left in the wallet is given up (the partner is told so before confirming); a payout
 * already requested stays on record for Finance with the UPI ID it was requested to.
 */

export const DELETED_PARTNER_NAME = 'Deleted account';

/** Placeholder mobile / email of an erased account: unique, and never a valid sign-in identifier. */
export function deletedPlaceholders(partnerId: string) {
  return { mobile: `deleted-${partnerId}`, email: `deleted-${partnerId}@deleted.invalid` };
}

export interface DeletionFeedbackInput {
  reasons: PartnerDeletionReason[];
  comment?: string;
}

export async function deletePartnerAccount(
  partnerId: string,
  feedback: DeletionFeedbackInput,
  source: 'APP' | 'WEB'
): Promise<PartnerDeleteAccountResult> {
  return prisma.$transaction(
    async (tx) => {
      // The wallet lock: no redemption or transfer of this wallet can land while it closes.
      await lockWallet(tx, partnerId);
      const partner = await tx.partner.findUnique({ where: { id: partnerId } });
      if (!partner) throw new HttpError(404, 'Partner account not found', 'PARTNER_NOT_FOUND');
      if (partner.deletedAt) {
        // Deleting twice (a retry after a dropped connection) is not an error.
        return { deleted: true, partnerCode: partner.partnerCode, deletedAt: partner.deletedAt.toISOString() };
      }

      const balance = await availablePoints(tx, partnerId);
      const deletedAt = new Date();
      const placeholder = deletedPlaceholders(partnerId);
      const { mobile: oldMobile, email: oldEmail } = partner;

      await tx.partner.update({
        where: { id: partnerId },
        data: {
          name: DELETED_PARTNER_NAME,
          mobile: placeholder.mobile,
          email: placeholder.email,
          passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
          city: null,
          state: null,
          pincode: null,
          dateOfBirth: null,
          dobChangedAt: null,
          photoUrl: null,
          upiId: null,
          referredByText: null,
          status: 'SUSPENDED',
          deletedAt,
        },
      });
      await tx.qRCode.updateMany({ where: { partnerId }, data: { status: 'REVOKED' } });
      await tx.pushDevice.deleteMany({ where: { partnerId } });
      await tx.notification.deleteMany({ where: { partnerId } });
      await tx.referralShare.deleteMany({ where: { partnerId } });
      // Pending sign-in / transfer codes, and any registration codes for the old contact details.
      await tx.otpVerification.deleteMany({
        where: {
          identifier: {
            in: [`partner-login:${partnerId}`, `wallet-transfer:${partnerId}`, `partner-delete:${partnerId}`, oldMobile, oldEmail],
          },
        },
      });
      // The referred-customer record of the same person (their mobile, name and email).
      const customer = await tx.customer.findUnique({ where: { partnerId } });
      if (customer) {
        await tx.customer.update({
          where: { id: customer.id },
          data: { partnerId: null, name: DELETED_PARTNER_NAME, email: null, mobile: `deleted-${customer.id}` },
        });
      }

      await tx.partnerDeletionFeedback.create({
        data: {
          partnerCode: partner.partnerCode,
          reasons: [...new Set(feedback.reasons)],
          comment: feedback.comment ?? null,
          source,
          balancePoints: balance.gt(0) ? balance : 0,
          joinedAt: partner.createdAt,
        },
      });

      return { deleted: true, partnerCode: partner.partnerCode, deletedAt: deletedAt.toISOString() };
    },
    { maxWait: 10_000, timeout: 20_000 }
  );
}

/**
 * The verified partner id of a session that still belongs to a live account. Partner sessions never
 * expire, so a phone that was signed in when the account was deleted (in the app on another phone,
 * or on the website) is told 410 PARTNER_DELETED and the app signs out.
 */
export async function requireLivePartnerId(req: NextRequest): Promise<string> {
  const partnerId = requirePartnerId(req);
  const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { deletedAt: true } });
  if (partner?.deletedAt) {
    throw new HttpError(410, 'This account has been deleted.', 'PARTNER_DELETED');
  }
  return partnerId;
}

/** An erased account (for the Super Admin pages). */
export function isDeletedPartner(partner: Pick<Partner, 'deletedAt'>): boolean {
  return partner.deletedAt !== null;
}

/**
 * The App Store / Play review account (REVIEW_LOGIN_EMAIL) is created afresh when it does not exist,
 * so a reviewer who deletes it (which is what review asks them to try) does not lock the next
 * reviewer out. The deletion itself is real: the old account stays erased and this is a new partner.
 * Returns null for every other email, or when the review sign-in code is not configured.
 */
export async function ensureReviewPartner(email: string) {
  if (!reviewLoginOtp(email)) return null;
  const normalized = email.trim().toLowerCase();
  const existing = await prisma.partner.findUnique({ where: { email: normalized }, include: activeQrInclude });
  if (existing) return existing;

  const preferred = process.env.REVIEW_LOGIN_MOBILE?.trim() || '9000000001';
  const candidates = [preferred, ...Array.from({ length: 8 }, (_, i) => `900000000${i + 2}`)];
  const taken = new Set(
    (await prisma.partner.findMany({ where: { mobile: { in: candidates } }, select: { mobile: true } })).map((p) => p.mobile)
  );
  const mobile = candidates.find((m) => !taken.has(m));
  if (!mobile) return null;

  const hex = (bytes: number) => crypto.randomBytes(bytes).toString('hex').toUpperCase();
  return prisma.partner.create({
    data: {
      partnerCode: `LMW-P-${hex(3)}`,
      name: 'App Review',
      mobile,
      email: normalized,
      passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
      city: 'Puducherry',
      state: 'Puducherry',
      pincode: '605001',
      status: 'ACTIVE',
      qrCodes: {
        create: [
          { code: `LMW-DISC-${hex(8)}`, type: 'DEFAULT_DISCOUNT', status: 'ACTIVE' },
          { code: `LMW-REF-${hex(8)}`, type: 'REFERRAL', status: 'ACTIVE' },
        ],
      },
    },
    include: activeQrInclude,
  });
}

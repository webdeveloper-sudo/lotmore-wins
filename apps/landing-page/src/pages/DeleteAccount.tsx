import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, HeartCrack, Loader2, Smartphone, Trash2 } from 'lucide-react';
import { Wordmark } from '../components/Brand';
import { useDocumentTitle } from '../components/Legal';
import { API_URL } from '../lib/app-links';

/** The same reasons as the Partner App's delete page (codes match PARTNER_DELETION_REASONS on the server). */
const REASONS = [
  { code: 'NO_OUTLETS_NEARBY', label: 'Not enough outlets near me' },
  { code: 'OFFERS_NOT_USEFUL', label: 'The offers aren’t useful to me' },
  { code: 'TOO_MANY_NOTIFICATIONS', label: 'Too many notifications' },
  { code: 'PRIVACY', label: 'Privacy concerns' },
  { code: 'HARD_TO_USE', label: 'The app is hard to use' },
  { code: 'OTHER_ACCOUNT', label: 'I have another account' },
  { code: 'OTHER', label: 'Something else' },
] as const;

type Step = 'identify' | 'verify' | 'done';

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.message ?? 'Something went wrong. Please try again.');
  return json.data as T;
}

/**
 * /delete-account — delete a Lot More Wins partner account without the app (Google Play's account
 * deletion link; also linked from the privacy policy). The person proves the account is theirs with
 * a code sent to its registered contact, picks optional reasons, types DELETE and confirms. The
 * server erases the account exactly as the in-app Delete account page does.
 */
export default function DeleteAccount() {
  useDocumentTitle('Delete your Lot More Wins account');
  const [step, setStep] = useState<Step>('identify');
  const [identifier, setIdentifier] = useState('');
  const [destination, setDestination] = useState('');
  const [otp, setOtp] = useState('');
  const [reasons, setReasons] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [typed, setTyped] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [partnerCode, setPartnerCode] = useState('');

  const confirmed = typed.trim().toUpperCase() === 'DELETE';
  const canDelete = /^\d{6}$/.test(otp.trim()) && confirmed;

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const sent = await post<{ destination: string; mode: string }>('/partner/account-deletion/otp', { identifier: identifier.trim() });
      setDestination(sent.destination);
      setStep('verify');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    setConfirmOpen(false);
    setBusy(true);
    setError(null);
    try {
      const result = await post<{ partnerCode: string }>('/partner/account-deletion/web', {
        identifier: identifier.trim(),
        otp: otp.trim(),
        confirm: 'DELETE',
        reasons,
        comment: comment.trim() || undefined,
      });
      setPartnerCode(result.partnerCode);
      setStep('done');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (code: string) => setReasons((r) => (r.includes(code) ? r.filter((c) => c !== code) : [...r, code]));

  return (
    <div className="canvas-fill relative min-h-screen">
      <header className="relative mx-auto flex h-[4.5rem] max-w-stage items-center justify-between px-5 sm:px-8">
        <Link to="/" aria-label="Lot More Wins home">
          <Wordmark label="Partner" />
        </Link>
      </header>

      <main className="relative mx-auto max-w-lg px-5 pb-20 pt-4 sm:px-8">
        {step === 'done' ? (
          <div className="py-12 text-center">
            <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gilt">
              <CheckCircle2 className="h-10 w-10 text-[#1A0A0D]" />
            </span>
            <h1 className="mt-6 text-3xl font-semibold">Your account has been deleted</h1>
            <p className="mt-3 font-light text-ivory-muted">
              Account {partnerCode} and its personal details have been erased, and its QR codes no longer work. If the app is still open
              on a phone, it will sign out by itself.
            </p>
            <p className="mt-6 text-gilt-bright">Thank you for being part of Lot More Wins. You’re always welcome back 💛</p>
            <Link to="/" className="btn-ghost mt-10 inline-flex">
              Back to Lot More Wins
            </Link>
          </div>
        ) : (
          <>
            <div className="text-center">
              <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-gilt/40 bg-gilt/10">
                <HeartCrack className="h-9 w-9 text-gilt" />
              </span>
              <p className="eyebrow mt-6">Account deletion</p>
              <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight">Delete your partner account</h1>
              <p className="mt-3 font-light text-ivory-muted">We’re sad to see you go. Deleting your account is permanent.</p>
            </div>

            <div className="mt-8 flex gap-3 rounded-2xl border border-gilt/30 bg-white/[0.04] p-4 text-sm">
              <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-gilt" />
              <p className="font-light text-ivory-soft">
                Have the app? You can also delete your account there: open the <strong className="font-medium text-ivory">Profile</strong>{' '}
                tab and tap <strong className="font-medium text-ivory">Delete account</strong>.
              </p>
            </div>

            <section className="mt-6 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
              <h2 className="text-sm font-medium uppercase tracking-[0.18em] text-gilt">What happens</h2>
              <ul className="mt-3 space-y-2 text-sm font-light text-ivory-soft">
                <li>• Your name, mobile, email, address, birthday and photo are erased right away.</li>
                <li>• Your wallet balance and referral progress are lost. They can’t be paid out or moved afterwards.</li>
                <li>• Both of your QR codes stop working at every outlet.</li>
                <li>• Bills from outlets are kept without your personal details, as accounting rules require.</li>
                <li>• You can register again later with the same mobile number, as a new partner.</li>
              </ul>
            </section>

            {error && (
              <div role="alert" className="mt-6 flex gap-2 rounded-xl border border-red-300/40 bg-red-400/10 p-3 text-sm text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            {step === 'identify' && (
              <form onSubmit={sendCode} className="mt-6">
                <label htmlFor="identifier" className="text-sm font-medium">
                  Your registered mobile number or email
                </label>
                <input
                  id="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  placeholder="10-digit mobile or email"
                  className="mt-2 w-full rounded-xl border border-white/20 bg-black/20 px-4 py-3 text-ivory placeholder:text-ivory-muted/60 focus:border-gilt focus:outline-none"
                />
                <p className="mt-2 text-xs font-light text-ivory-muted">We’ll send a 6-digit code to confirm the account is yours.</p>
                <button type="submit" disabled={busy || identifier.trim().length < 3} className="btn-gold mt-5 w-full justify-center disabled:opacity-50">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Send code
                </button>
              </form>
            )}

            {step === 'verify' && (
              <div className="mt-6 space-y-6">
                <div>
                  <label htmlFor="otp" className="text-sm font-medium">
                    Code sent to {destination}
                  </label>
                  <input
                    id="otp"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6-digit code"
                    className="mt-2 w-full rounded-xl border border-white/20 bg-black/20 px-4 py-3 text-center text-xl tracking-[0.5em] text-ivory focus:border-gilt focus:outline-none"
                  />
                  <button type="button" onClick={() => void sendCode()} disabled={busy} className="mt-2 text-xs text-gilt-bright hover:underline">
                    Send a new code
                  </button>
                </div>

                <div>
                  <p className="text-sm font-medium">Why are you leaving? (optional)</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {REASONS.map((r) => {
                      const on = reasons.includes(r.code);
                      return (
                        <button
                          key={r.code}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggle(r.code)}
                          className={`rounded-full border px-3 py-1.5 text-sm transition ${
                            on ? 'border-gilt bg-gilt text-[#1A0A0D]' : 'border-white/25 bg-white/[0.05] text-ivory hover:border-gilt/60'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value.slice(0, 500))}
                    rows={3}
                    placeholder="Anything else you’d like to tell us? (optional)"
                    className="mt-3 w-full rounded-xl border border-white/20 bg-black/20 px-4 py-3 text-sm text-ivory placeholder:text-ivory-muted/60 focus:border-gilt focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="typed" className="text-sm font-medium">
                    Type <span className="text-red-300">DELETE</span> to confirm
                  </label>
                  <input
                    id="typed"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    autoComplete="off"
                    placeholder="DELETE"
                    className={`mt-2 w-full rounded-xl border bg-black/20 px-4 py-3 text-center text-lg font-semibold uppercase tracking-[0.4em] text-ivory focus:outline-none ${
                      confirmed ? 'border-emerald-300/70' : 'border-red-300/50'
                    }`}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy || !canDelete}
                  className="flex w-full items-center justify-center gap-2 rounded-full border border-red-300/50 bg-[#D12426] px-6 py-3 font-medium text-white transition hover:bg-[#b51d1f] disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete my account
                </button>
                <Link to="/" className="block text-center text-sm text-ivory-muted hover:text-ivory">
                  Cancel, keep my account
                </Link>
              </div>
            )}
          </>
        )}
      </main>

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-5 backdrop-blur-sm"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="relative w-full max-w-sm rounded-3xl border border-white/15 bg-[#8E1010] p-6 pt-12 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="absolute -top-9 left-1/2 flex h-[72px] w-[72px] -translate-x-1/2 items-center justify-center rounded-full border-4 border-[#8E1010] bg-[#D12426]">
              <Trash2 className="h-8 w-8 text-white" />
            </span>
            <h2 id="confirm-title" className="text-xl font-semibold">
              Delete your account forever?
            </h2>
            <p className="mt-2 text-sm font-light text-ivory-soft">
              Your account, QR codes and personal details will be erased right away, and your wallet balance will be lost. This can’t be
              undone.
            </p>
            <button
              type="button"
              onClick={() => void deleteAccount()}
              className="mt-6 w-full rounded-full bg-[#D12426] px-6 py-3 font-medium text-white transition hover:bg-[#b51d1f]"
            >
              Yes, delete forever
            </button>
            <button type="button" onClick={() => setConfirmOpen(false)} autoFocus className="btn-ghost mt-3 w-full justify-center">
              Cancel, keep my account
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

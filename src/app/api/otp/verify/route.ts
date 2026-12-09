// Tasdiqlash kodini tekshirish. Muvaffaqiyatli bo'lsa, buyurtma uchun 30 daqiqalik token beriladi.
import { requireSession } from '@/lib/server/session';
import { isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';
import { checkOtpCode, createPhoneVerifiedToken, readOtpChallenge } from '@/lib/server/otp';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const ch = readOtpChallenge(body?.challenge);
  if (!ch || ch.sub !== session.sub) {
    return Response.json({ ok: false, error: 'expired' }, { status: 400 });
  }
  // Har bir kod uchun ko'pi bilan 5 urinish (4 xonali kodni terib topishdan himoya)
  if (isRateLimited(`otp-verify:${ch.nonce}`, 5, 10 * 60_000)) return tooManyRequests();

  if (!checkOtpCode(ch, body?.code)) {
    return Response.json({ ok: false, error: 'wrong_code' }, { status: 400 });
  }
  return Response.json({ ok: true, verification: createPhoneVerifiedToken(session.sub, ch.phone, ch.real) });
}

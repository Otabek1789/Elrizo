// Telefon raqamiga tasdiqlash kodini yuborish (faqat tizimga kirgan foydalanuvchi uchun).
// Kod serverda yaratiladi; brauzerga faqat imzolangan challenge qaytadi.
import { requireSession } from '@/lib/server/session';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';
import {
  createOtpChallenge,
  generateOtp,
  isSmsProviderConfigured,
  isValidUzPhoneDigits,
  phoneDigits,
} from '@/lib/server/otp';
import { sendVerificationSms } from '@/lib/smsService';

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

  const phone = phoneDigits(body?.phone);
  if (!isValidUzPhoneDigits(phone)) {
    return Response.json({ ok: false, error: 'invalid_phone' }, { status: 400 });
  }

  // Bir raqamga va bir foydalanuvchiga 10 daqiqada ko'pi bilan 3 ta SMS (SMS narxi va spamdan himoya)
  if (
    isRateLimited(`otp-send:phone:${phone}`, 3, 10 * 60_000) ||
    isRateLimited(`otp-send:user:${session.sub}`, 5, 10 * 60_000) ||
    isRateLimited(`otp-send:ip:${getClientIp(req)}`, 10, 10 * 60_000)
  ) {
    return tooManyRequests();
  }

  const code = generateOtp();
  const providerConfigured = isSmsProviderConfigured();
  let realSent = false;

  if (providerConfigured) {
    const result = await sendVerificationSms(phone, code);
    realSent = result.isRealSmsSent;
    if (!realSent) {
      // Provayder sozlangan, lekin yuborilmadi — kodni hech qachon brauzerga qaytarmaymiz
      return Response.json({ ok: false, error: 'sms_failed' }, { status: 502 });
    }
  }

  const { token } = createOtpChallenge(session.sub, phone, code, realSent);
  return Response.json({
    ok: true,
    challenge: token,
    // Demo rejim (SMS provayderi ulanmagan): kod ko'rsatiladi, buyurtma "tasdiqlanmagan" deb belgilanadi
    ...(providerConfigured ? {} : { demo: true, demoCode: code }),
  });
}

// FAQAT SERVERDA ishlatiladi.
// Telefon raqamini SMS kod orqali tasdiqlash (stateless, imzolangan tokenlar bilan).
//
//   1) /api/otp/send   — kod serverda yaratiladi va SMS bilan yuboriladi. Brauzerga faqat imzolangan
//                        "challenge" qaytadi (kodning HMAC'i ichida, kodning o'zi emas).
//   2) /api/otp/verify — challenge + kod tekshiriladi va 30 daqiqalik "phone verified" token beriladi.
//   3) /api/orders     — nasiya buyurtmasi shu tokensiz qabul qilinmaydi.
//
// SMS provayderi (Eskiz) sozlanmagan bo'lsa — "demo" rejim: kod javobda qaytariladi, lekin
// buyurtmada phone_verified = false bo'lib qoladi, admin buni ko'radi.
import crypto from 'crypto';
import { signToken, verifyToken } from './session';

const CODE_TTL_MS = 5 * 60 * 1000;
const VERIFIED_TTL_MS = 30 * 60 * 1000;

interface OtpChallenge {
  kind: 'otp';
  sub: string;
  phone: string; // faqat raqamlar: 998XXXXXXXXX
  nonce: string;
  codeHash: string;
  real: boolean; // haqiqiy SMS yuborilganmi
  exp: number;
}

interface PhoneVerified {
  kind: 'phone_verified';
  sub: string;
  phone: string;
  real: boolean;
  exp: number;
}

export const phoneDigits = (v: unknown): string => {
  const d = String(v ?? '').replace(/\D/g, '');
  return d.length === 9 ? `998${d}` : d;
};

export const isValidUzPhoneDigits = (d: string) => /^998\d{9}$/.test(d);

function hashCode(code: string, nonce: string): string {
  return crypto.createHash('sha256').update(`${nonce}:${code}`).digest('hex');
}

export function isSmsProviderConfigured(): boolean {
  return Boolean(process.env.ESKIZ_TOKEN || (process.env.ESKIZ_EMAIL && process.env.ESKIZ_PASSWORD));
}

export function generateOtp(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function createOtpChallenge(sub: string, phone: string, code: string, real: boolean): { token: string; nonce: string } {
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload: OtpChallenge = {
    kind: 'otp',
    sub,
    phone,
    nonce,
    codeHash: hashCode(code, nonce),
    real,
    exp: Date.now() + CODE_TTL_MS,
  };
  return { token: signToken(payload), nonce };
}

export function readOtpChallenge(token: unknown): OtpChallenge | null {
  const ch = verifyToken<OtpChallenge>(typeof token === 'string' ? token : null);
  return ch && ch.kind === 'otp' ? ch : null;
}

export function checkOtpCode(ch: OtpChallenge, code: unknown): boolean {
  const a = Buffer.from(hashCode(String(code ?? '').trim(), ch.nonce));
  const b = Buffer.from(ch.codeHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createPhoneVerifiedToken(sub: string, phone: string, real: boolean): string {
  const payload: PhoneVerified = { kind: 'phone_verified', sub, phone, real, exp: Date.now() + VERIFIED_TTL_MS };
  return signToken(payload);
}

/** Buyurtma uchun: token shu foydalanuvchi va shu telefon raqamiga berilganmi */
export function readPhoneVerifiedToken(token: unknown, sub: string, phone: unknown): PhoneVerified | null {
  const v = verifyToken<PhoneVerified>(typeof token === 'string' ? token : null);
  if (!v || v.kind !== 'phone_verified' || v.sub !== sub) return null;
  return v.phone === phoneDigits(phone) ? v : null;
}

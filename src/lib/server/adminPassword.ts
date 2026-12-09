// FAQAT SERVERDA: admin parolini vaqtga bog'liq bo'lmagan usulda solishtirish
import crypto from 'crypto';

export function checkAdminPassword(password: string): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !password) return false;
  const ha = crypto.createHash('sha256').update(password).digest();
  const hb = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(ha, hb);
}

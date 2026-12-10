// FAQAT SERVERDA ishlatiladi.
// Telegram Mini App'dan kelgan initData imzosini tekshirish (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).
import crypto from 'crypto';

const MAX_AGE_SEC = 24 * 60 * 60;

export interface TelegramWebAppUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export function verifyTelegramInitData(initData: unknown): TelegramWebAppUser | null {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken || typeof initData !== 'string' || !initData || initData.length > 8192) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const dataCheckString = Array.from(params.entries())
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');

  const a = Buffer.from(hash);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const authDate = Number(params.get('auth_date'));
  const ageSec = Date.now() / 1000 - authDate;
  // Juda eski yoki kelajakdagi (soat farqi 5 daqiqadan ortiq) auth_date qabul qilinmaydi
  if (!Number.isFinite(authDate) || authDate <= 0 || ageSec > MAX_AGE_SEC || ageSec < -300) return null;

  try {
    const user = JSON.parse(params.get('user') || 'null');
    return user && typeof user.id === 'number' ? user : null;
  } catch {
    return null;
  }
}

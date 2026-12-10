// FAQAT SERVERDA ishlatiladi.
// Foydalanuvchi sessiyasi: HMAC bilan imzolangan, HttpOnly cookie.
// Brauzer uni o'qiy ham, o'zgartira ham olmaydi: rolni (admin/user) faqat server belgilaydi.
import crypto from 'crypto';

export type Role = 'admin' | 'user';

export interface Session {
  sub: string; // foydalanuvchi identifikatori (email yoki tg:<chatId>)
  email: string; // profil kaliti (Telegram foydalanuvchilari uchun <id>@telegram.org)
  role: Role;
  tgChatId?: string;
  tgUsername?: string;
  exp: number; // ms
}

const COOKIE_NAME = 'elrizo_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 kun

export const ADMIN_EMAIL = 'otabek1789@gmail.com';
export const ADMIN_TG_USERNAMES = ['otabek1789', 'otabek', 'yahyo0526'];

export function isAdminEmail(email?: string | null): boolean {
  return !!email && email.trim().toLowerCase() === ADMIN_EMAIL;
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET sozlanmagan yoki juda qisqa (kamida 32 belgi)');
  }
  return secret;
}

function hmac(data: string): string {
  return crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
}

/** Ixtiyoriy obyektni imzolangan satrga aylantirish */
export function signToken(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(body)}`;
}

/** Imzoni va muddatini tekshirish. Noto'g'ri bo'lsa null */
export function verifyToken<T extends { exp: number }>(token: string | undefined | null): T | null {
  if (!token || typeof token !== 'string') return null;
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = hmac(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

/**
 * Barcha tokenlar bitta kalit bilan imzolanadi, shuning uchun sessiya cookie'siga boshqa turdagi
 * imzolangan token (kirish challenge'i, OTP challenge, telefon tokeni) qo'yilsa — u sessiya sifatida
 * qabul qilinmasligi uchun shaklini tekshiramiz.
 */
function isSessionShape(p: any): p is Session {
  return (
    !!p &&
    typeof p === 'object' &&
    !('kind' in p) &&
    !('codeHash' in p) &&
    typeof p.sub === 'string' &&
    p.sub.length > 0 &&
    typeof p.email === 'string' &&
    p.email.length > 0 &&
    (p.role === 'admin' || p.role === 'user')
  );
}

export function getSession(req: Request): Session | null {
  try {
    const payload = verifyToken<Session>(readCookie(req, COOKIE_NAME));
    return isSessionShape(payload) ? payload : null;
  } catch {
    return null;
  }
}

export function createSession(data: Omit<Session, 'exp'>): Session {
  return { ...data, email: data.email.trim().toLowerCase(), exp: Date.now() + SESSION_TTL_MS };
}

function cookieAttrs(maxAgeSec: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

/** JSON javob + sessiya cookie */
export function jsonWithSession(data: unknown, session: Session, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.append(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(signToken(session))}; ${cookieAttrs(Math.floor(SESSION_TTL_MS / 1000))}`
  );
  return Response.json(data, { ...init, headers });
}

export function jsonClearSession(data: unknown): Response {
  const headers = new Headers();
  headers.append('Set-Cookie', `${COOKIE_NAME}=; ${cookieAttrs(0)}`);
  return Response.json(data, { headers });
}

/** Faqat admin uchun: aks holda 401/403 javobini qaytaradi */
export function requireAdmin(req: Request): Session | Response {
  const session = getSession(req);
  if (!session) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  if (session.role !== 'admin') return Response.json({ ok: false, error: 'forbidden' }, { status: 403 });
  return session;
}

export function requireSession(req: Request): Session | Response {
  const session = getSession(req);
  if (!session) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  return session;
}

// ---------- Telegram tasdiqlash kodi (stateless challenge) ----------

interface TelegramChallenge {
  kind?: 'tg_login'; // eski (kind'siz) challenge'lar ham 5 daqiqa davomida qabul qilinadi
  chatId: string;
  username: string;
  nonce: string;
  codeHash: string;
  exp: number;
}

const CODE_TTL_MS = 5 * 60 * 1000;

function hashCode(code: string, nonce: string): string {
  return crypto.createHmac('sha256', getSecret()).update(`${nonce}:${code}`).digest('hex');
}

export function generateLoginCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function createTelegramChallenge(chatId: string, username: string, code: string): string {
  const nonce = crypto.randomBytes(12).toString('hex');
  const challenge: TelegramChallenge = {
    kind: 'tg_login',
    chatId: String(chatId),
    username: username.toLowerCase().replace(/^@/, ''),
    nonce,
    codeHash: hashCode(code, nonce),
    exp: Date.now() + CODE_TTL_MS,
  };
  return signToken(challenge);
}

export function verifyTelegramChallenge(
  token: string,
  code: string
): { ok: true; chatId: string; username: string; nonce: string } | { ok: false; nonce?: string } {
  const ch = readTelegramChallenge(token);
  if (!ch) return { ok: false };
  const a = Buffer.from(hashCode(code, ch.nonce));
  const b = Buffer.from(ch.codeHash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, nonce: ch.nonce };
  return { ok: true, chatId: ch.chatId, username: ch.username, nonce: ch.nonce };
}

export function readTelegramChallenge(token: string): TelegramChallenge | null {
  const ch = verifyToken<TelegramChallenge>(token) as any;
  // Boshqa turdagi imzolangan tokenlar (sessiya, OTP, telefon tokeni) challenge sifatida qabul qilinmaydi
  if (
    !ch ||
    (ch.kind !== undefined && ch.kind !== 'tg_login') ||
    'role' in ch ||
    typeof ch.chatId !== 'string' ||
    !ch.chatId ||
    typeof ch.username !== 'string' ||
    typeof ch.nonce !== 'string' ||
    typeof ch.codeHash !== 'string'
  ) {
    return null;
  }
  return ch as TelegramChallenge;
}

/** Telegram administratorlarining chat ID lari: TELEGRAM_ADMIN_CHAT_ID + (vergul bilan) TELEGRAM_ADMIN_CHAT_IDS */
export function getAdminTelegramChatIds(): string[] {
  const ids = [process.env.TELEGRAM_ADMIN_CHAT_ID || '7373118052', ...(process.env.TELEGRAM_ADMIN_CHAT_IDS || '').split(',')];
  return ids.map((v) => v.trim()).filter(Boolean);
}

/**
 * Telegram orqali kirgan foydalanuvchi admin bo'ladimi. Username'ning o'zi yetarli emas: username'lar
 * o'zgaradi va bo'shab qoladi (masalan "otabek" begona odamga tegishli bo'lishi mumkin), shuning uchun
 * kod yuborilgan chat ham administrator chati bo'lishi shart.
 */
export function isAdminTelegramLogin(username: string, chatId: string): boolean {
  const u = String(username || '').toLowerCase().replace(/^@/, '');
  return ADMIN_TG_USERNAMES.includes(u) && getAdminTelegramChatIds().includes(String(chatId));
}

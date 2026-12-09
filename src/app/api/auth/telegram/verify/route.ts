// Telegram orqali kirish: 2-bosqich — kodni tekshirib, server sessiyasini ochish.
import {
  ADMIN_EMAIL,
  ADMIN_TG_USERNAMES,
  createSession,
  jsonWithSession,
  readTelegramChallenge,
  verifyTelegramChallenge,
} from '@/lib/server/session';
import { checkAdminPassword } from '@/lib/server/adminPassword';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (isRateLimited(`tg-verify:${ip}`, 15, 15 * 60_000)) return tooManyRequests();

  let challenge = '';
  let code = '';
  try {
    const body = await req.json();
    challenge = String(body?.challenge || '');
    code = String(body?.code || '').trim();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (!challenge || !code) return Response.json({ ok: false }, { status: 400 });

  const ch = readTelegramChallenge(challenge);
  if (!ch) return Response.json({ ok: false, error: 'expired' }, { status: 401 });

  // Har bir kod uchun ko'pi bilan 5 ta urinish (4 xonali kodni tanlab topishdan himoya)
  if (isRateLimited(`tg-verify-nonce:${ch.nonce}`, 5, 10 * 60_000)) {
    return Response.json({ ok: false, error: 'too_many_attempts' }, { status: 429 });
  }

  const isAdminUsername = ADMIN_TG_USERNAMES.includes(ch.username);
  const result = verifyTelegramChallenge(challenge, code);
  const adminByPassword = !result.ok && isAdminUsername && checkAdminPassword(code);

  if (!result.ok && !adminByPassword) {
    return Response.json({ ok: false, error: 'invalid_code' }, { status: 401 });
  }

  if (isAdminUsername) {
    const session = createSession({
      sub: 'admin',
      email: ADMIN_EMAIL,
      role: 'admin',
      tgChatId: ch.chatId,
      tgUsername: ch.username,
    });
    return jsonWithSession({ ok: true, role: 'admin', email: ADMIN_EMAIL, username: ch.username }, session);
  }

  const identifier = ch.username || ch.chatId;
  const session = createSession({
    sub: `tg:${ch.chatId}`,
    email: `${identifier}@telegram.org`,
    role: 'user',
    tgChatId: ch.chatId,
    tgUsername: ch.username,
  });
  return jsonWithSession(
    { ok: true, role: 'user', email: session.email, username: ch.username, chatId: ch.chatId },
    session
  );
}

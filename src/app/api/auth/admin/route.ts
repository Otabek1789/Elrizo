// Administrator parolini SERVERDA tekshirish va admin sessiyasini ochish.
// Parol ADMIN_PASSWORD muhit o'zgaruvchisida saqlanadi (Vercel > Settings > Environment Variables).
import { ADMIN_EMAIL, createSession, jsonWithSession } from '@/lib/server/session';
import { checkAdminPassword } from '@/lib/server/adminPassword';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (!process.env.ADMIN_PASSWORD) {
    console.error('ADMIN_PASSWORD sozlanmagan');
    return Response.json({ ok: false, error: 'not_configured' }, { status: 500 });
  }

  if (isRateLimited(`admin-login:${getClientIp(req)}`, 10, 15 * 60_000)) {
    return tooManyRequests();
  }

  let password = '';
  try {
    const body = await req.json();
    password = String(body?.password || '');
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  if (!checkAdminPassword(password)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const session = createSession({ sub: 'admin', email: ADMIN_EMAIL, role: 'admin' });
  return jsonWithSession({ ok: true, role: 'admin', email: ADMIN_EMAIL }, session);
}

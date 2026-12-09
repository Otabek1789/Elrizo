// Supabase Auth (email/parol yoki Google) orqali kirgan foydalanuvchiga server sessiyasini ochish.
// Brauzer Supabase access_token yuboradi, server uni Supabase'ning o'zida tekshiradi.
import { createSession, isAdminEmail, jsonWithSession } from '@/lib/server/session';
import { getSupabaseAnon } from '@/lib/server/supabaseAdmin';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (isRateLimited(`sb-session:${getClientIp(req)}`, 30, 60_000)) return tooManyRequests();

  let accessToken = '';
  try {
    const body = await req.json();
    accessToken = String(body?.access_token || '');
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (!accessToken) return Response.json({ ok: false }, { status: 400 });

  const { data, error } = await getSupabaseAnon().auth.getUser(accessToken);
  const email = data?.user?.email;
  if (error || !email) {
    return Response.json({ ok: false, error: 'invalid_token' }, { status: 401 });
  }

  // Admin huquqi faqat Google orqali tasdiqlangan admin emailiga beriladi.
  // (Email/parol bilan ro'yxatdan o'tib admin emailini "egallab olish"ning oldini olish uchun)
  const meta = data.user.app_metadata || {};
  const providers: string[] = Array.isArray(meta.providers)
    ? meta.providers
    : meta.provider
      ? [String(meta.provider)]
      : [];
  const viaGoogle = providers.includes('google');
  if (isAdminEmail(email) && !viaGoogle) {
    return Response.json({ ok: false, error: 'admin_requires_password' }, { status: 403 });
  }
  const role = isAdminEmail(email) && viaGoogle ? 'admin' : 'user';
  const session = createSession({ sub: data.user.id, email, role });
  return jsonWithSession({ ok: true, role, email: session.email }, session);
}

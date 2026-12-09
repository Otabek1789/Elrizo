// Foydalanuvchi profili API: har kim FAQAT o'z profilini (sessiyadagi email bo'yicha) o'qiy va yoza oladi.
// is_admin / role ni brauzer belgilay olmaydi — ular sessiyadan olinadi.
import { requireSession } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

export const dynamic = 'force-dynamic';

const EDITABLE = [
  'full_name', 'phone', 'city', 'address', 'passport_or_pinfl', 'avatar_url',
  'scoring_limit', 'used_limit', 'cashback_balance', 'loyalty_card_number',
];

export async function GET(req: Request) {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { data, error } = await getSupabaseAdmin()
    .from('user_profiles')
    .select('*')
    .eq('email', session.email)
    .maybeSingle();

  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true, data: data || null });
}

export async function PUT(req: Request) {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const payload: Record<string, unknown> = {};
  for (const key of EDITABLE) {
    if (body?.[key] !== undefined) {
      const v = body[key];
      payload[key] = typeof v === 'string' ? v.slice(0, 1000) : v;
    }
  }

  const db = getSupabaseAdmin();
  const { data: existing } = await db.from('user_profiles').select('id').eq('email', session.email).maybeSingle();

  const row = {
    ...payload,
    id: existing?.id || String(body?.id || session.sub).slice(0, 100),
    email: session.email,
    is_admin: session.role === 'admin',
    role: session.role,
    updated_at: new Date().toISOString(),
  };

  const { error } = await db.from('user_profiles').upsert(row, { onConflict: 'email' });
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

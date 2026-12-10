// Foydalanuvchi profili API: har kim FAQAT o'z profilini (sessiyadagi email bo'yicha) o'qiy va yoza oladi.
// is_admin / role ni brauzer belgilay olmaydi — ular sessiyadan olinadi.
// Moliyaviy maydonlar (keshbek balansi, nasiya limiti) ham faqat server tomonidan o'zgartiriladi
// (buyurtma yaratilganda /api/orders orqali) — brauzer ularni yubora olsa ham e'tiborga olinmaydi.
import { requireSession } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

export const dynamic = 'force-dynamic';

const EDITABLE = ['full_name', 'phone', 'city', 'address', 'passport_or_pinfl', 'avatar_url', 'loyalty_card_number'];

export async function GET(req: Request) {
  const session = requireSession(req);
  if (session instanceof Response) return session;

  const { data, error } = await getSupabaseAdmin()
    .from('user_profiles')
    .select('*')
    .eq('email', session.email)
    .maybeSingle();

  if (error) {
    console.error('Profilni o\'qishda xatolik:', error);
    return Response.json({ ok: false, error: 'server_error' }, { status: 500 });
  }

  // Keshbek tarixi (jadval bo'lmasa bo'sh)
  const { data: txs } = await getSupabaseAdmin()
    .from('cashback_transactions')
    .select('id, order_id, type, amount, description, created_at')
    .eq('user_email', session.email)
    .order('created_at', { ascending: false })
    .limit(100);

  return Response.json({ ok: true, data: data || null, cashbackTransactions: txs || [] });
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
      // Faqat matn yoki null (obyekt/massiv kabi kutilmagan turlar ustunga yozilmaydi)
      if (typeof v === 'string') payload[key] = v.slice(0, 1000);
      else if (v === null) payload[key] = null;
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
  if (error) {
    console.error('Profilni saqlashda xatolik:', error);
    return Response.json({ ok: false, error: 'server_error' }, { status: 500 });
  }
  return Response.json({ ok: true });
}

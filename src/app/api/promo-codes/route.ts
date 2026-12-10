// Promokodlar API (faqat admin). Mijozlar faol kodlarni Supabase'dan to'g'ridan-to'g'ri o'qiydi,
// buyurtma summasini esa server (/api/orders) shu jadval bo'yicha qayta hisoblaydi.
//  GET    — barcha kodlar (nofaollari ham)
//  POST   — qo'shish / yangilash
//  DELETE — ?id=
import { requireAdmin } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

export const dynamic = 'force-dynamic';

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

export async function GET(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;
  const { data, error } = await getSupabaseAdmin().from('promo_codes').select('*').order('created_at', { ascending: false });
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true, data: data || [] });
}

export async function POST(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const code = String(body?.code ?? '').trim().toUpperCase();
  const discountType = body?.discountType === 'fixed' ? 'fixed' : 'percentage';
  const discountValue = num(body?.discountValue);
  const minOrderAmount = body?.minOrderAmount == null || body.minOrderAmount === '' ? 0 : num(body.minOrderAmount);
  // Faqat sana kiritilsa ("2026-12-31") — kod o'sha kun Toshkent vaqti bilan oxirigacha amal qiladi
  const rawExpiry = body?.expiresAt ? String(body.expiresAt).trim() : '';
  const expiresAt = rawExpiry
    ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(rawExpiry) ? `${rawExpiry}T23:59:59.999+05:00` : rawExpiry)
    : null;

  if (!/^[A-Z0-9_-]{2,40}$/.test(code)) return Response.json({ ok: false, error: 'invalid_code' }, { status: 400 });
  if (!(discountValue > 0) || (discountType === 'percentage' && discountValue > 100) || discountValue > 1e10) {
    return Response.json({ ok: false, error: 'invalid_discount' }, { status: 400 });
  }
  if (!(minOrderAmount >= 0)) return Response.json({ ok: false, error: 'invalid_min_order' }, { status: 400 });
  if (expiresAt && Number.isNaN(expiresAt.getTime())) return Response.json({ ok: false, error: 'invalid_expiry' }, { status: 400 });

  const row = {
    id: String(body?.id || `promo-${code.toLowerCase()}`).slice(0, 100),
    code,
    discount_type: discountType,
    discount_value: discountValue,
    description: String(body?.description ?? '').slice(0, 300),
    min_order_amount: minOrderAmount,
    expires_at: expiresAt ? expiresAt.toISOString() : null,
    is_active: body?.isActive !== false,
  };

  const { error } = await getSupabaseAdmin().from('promo_codes').upsert(row, { onConflict: 'id' });
  if (error) {
    const conflict = error.code === '23505';
    return Response.json({ ok: false, error: conflict ? 'code_exists' : error.message }, { status: conflict ? 409 : 500 });
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ ok: false }, { status: 400 });
  const { error } = await getSupabaseAdmin().from('promo_codes').delete().eq('id', id);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

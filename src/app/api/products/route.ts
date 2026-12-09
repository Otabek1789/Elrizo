// Tovarlarni o'zgartirish API (o'qish ommaviy: brauzer Supabase'dan to'g'ridan-to'g'ri o'qiydi).
//  POST   — faqat admin: tovar qo'shish/yangilash (upsert) yoki { seed: [...] } — boshlang'ich to'ldirish
//  PATCH  — faqat admin: { id, updates } (snake_case ustunlar)
//  DELETE — faqat admin: ?id=
import { requireAdmin } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';

export const dynamic = 'force-dynamic';

const COLUMNS = [
  'id', 'title', 'slug', 'price', 'original_price', 'discount_percentage', 'rating', 'reviews_count',
  'images', 'category_id', 'category_name', 'in_stock', 'stock_count', 'is_best_seller', 'is_weekly_offer',
  'has_zero_down', 'max_months', 'tags', 'specs', 'description', 'delivery_days', 'sku', 'colors',
  'storage_options', 'updated_at',
];

function pickColumns(obj: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const key of COLUMNS) {
    if (obj[key] !== undefined) out[key] = obj[key];
  }
  return out;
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
  const db = getSupabaseAdmin();

  if (Array.isArray(body?.seed)) {
    const { data: existing } = await db.from('products').select('id').limit(1);
    if (existing && existing.length > 0) return Response.json({ ok: true, seeded: false });
    const { error } = await db.from('products').insert(body.seed.slice(0, 1000).map(pickColumns));
    if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
    return Response.json({ ok: true, seeded: true });
  }

  const product = pickColumns(body?.product);
  if (!product.id) return Response.json({ ok: false, error: 'missing_id' }, { status: 400 });

  const { error } = await db.from('products').upsert(product, { onConflict: 'id' });
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

export async function PATCH(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  const id = String(body?.id || '');
  const updates = pickColumns(body?.updates);
  delete updates.id;
  if (!id || Object.keys(updates).length === 0) {
    return Response.json({ ok: false, error: 'invalid_input' }, { status: 400 });
  }

  const { error } = await getSupabaseAdmin().from('products').update(updates).eq('id', id);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ ok: false }, { status: 400 });

  const { error } = await getSupabaseAdmin().from('products').delete().eq('id', id);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

// Sharhlar API (o'qish ommaviy: brauzer Supabase'dan to'g'ridan-to'g'ri o'qiydi).
//  POST   — istalgan foydalanuvchi: yangi sharh (mavjudini o'zgartirib bo'lmaydi; admin esa yangilay oladi)
//  DELETE — faqat admin: ?id=
import { getSession, requireAdmin } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  if (isRateLimited(`review:${getClientIp(req)}`, 10, 10 * 60_000)) return tooManyRequests();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const isAdmin = getSession(req)?.role === 'admin';
  const id = String(body?.id || '').slice(0, 100);
  const productId = String(body?.product_id || '').slice(0, 100);
  const rating = Math.max(1, Math.min(5, Math.round(Number(body?.rating) || 5)));
  if (!id || !productId) return Response.json({ ok: false, error: 'invalid_input' }, { status: 400 });

  const base = {
    id,
    product_id: productId,
    user_name: String(body?.user_name || 'Mijoz').slice(0, 100),
    rating,
    comment: String(body?.comment || '').slice(0, 3000),
    verified_purchase: isAdmin ? body?.verified_purchase !== false : false,
    likes_count: isAdmin ? Number(body?.likes_count) || 0 : 0,
    created_at: new Date().toISOString(),
  };
  const images = Array.isArray(body?.images)
    ? body.images.filter((u: unknown) => typeof u === 'string' && u.length < 2_000_000).slice(0, 5)
    : [];

  const db = getSupabaseAdmin();
  const write = (row: Record<string, unknown>) =>
    isAdmin
      ? db.from('product_reviews').upsert(row, { onConflict: 'id' })
      : db.from('product_reviews').insert(row);

  let { error } = await write(images.length > 0 ? { ...base, images } : base);
  if (error && images.length > 0 && error.code !== '23505') {
    // Jadvalda images ustuni bo'lmasa — rasmsiz saqlash
    ({ error } = await write(base));
  }
  if (error) {
    const conflict = error.code === '23505';
    if (!conflict) console.error('Sharhni saqlashda xatolik:', error);
    return Response.json(
      { ok: false, error: conflict ? 'already_exists' : isAdmin ? error.message : 'server_error' },
      { status: conflict ? 409 : 500 }
    );
  }
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ ok: false }, { status: 400 });

  const { error } = await getSupabaseAdmin().from('product_reviews').delete().eq('id', id);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

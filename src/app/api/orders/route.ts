// Buyurtmalar API.
//  GET    — faqat admin: barcha buyurtmalar (mijozlarning shaxsiy ma'lumotlari bor!)
//  POST   — istalgan xaridor: yangi buyurtma yaratish (mavjudini ustidan yozib bo'lmaydi)
//  PATCH  — faqat admin: holatni o'zgartirish
//  DELETE — faqat admin
import { getSession, requireAdmin } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';
import { priceOrder } from '@/lib/server/pricing';

export const dynamic = 'force-dynamic';

const STATUSES = ['pending', 'scoring_approved', 'processing', 'delivered', 'paid', 'cancelled'] as const;
// Mijoz yangi buyurtmani faqat shu holatlarda yarata oladi ("paid"/"delivered" — faqat admin yoki to'lov tizimi)
const CUSTOMER_INITIAL_STATUSES = ['pending', 'scoring_approved', 'processing'];

const str = (v: unknown, max = 500) => (v === undefined || v === null ? null : String(v).slice(0, max));
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
// Summalar manfiy bo'la olmaydi (aks holda to'lov webhook'lari va hisobotlar buziladi)
const money = (v: unknown) => Math.max(0, Math.round(num(v)));

export async function GET(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  const { data, error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .select('*')
    .neq('payment_mode', 'telegram_bot_user')
    .not('contract_number', 'like', 'tg_session_%')
    .order('created_at', { ascending: false });

  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true, data: data || [] });
}

export async function POST(req: Request) {
  if (isRateLimited(`order:${getClientIp(req)}`, 10, 10 * 60_000)) return tooManyRequests();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }

  const contractNumber = str(body?.contractNumber, 64);
  if (!contractNumber || !/^[A-Za-z0-9_-]{4,64}$/.test(contractNumber) || contractNumber.startsWith('tg_')) {
    return Response.json({ ok: false, error: 'invalid_contract' }, { status: 400 });
  }
  if (!body?.customerName || !body?.phone) {
    return Response.json({ ok: false, error: 'missing_fields' }, { status: 400 });
  }

  const isAdmin = getSession(req)?.role === 'admin';
  const requestedStatus = String(body?.status || 'pending');
  const status = isAdmin
    ? (STATUSES as readonly string[]).includes(requestedStatus) ? requestedStatus : 'pending'
    : CUSTOMER_INITIAL_STATUSES.includes(requestedStatus) ? requestedStatus : 'pending';

  let items = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];

  // Mijoz buyurtmasi: summa, chegirma, keshbek va oylik to'lov serverda qayta hisoblanadi.
  // Brauzer yuborgan "jami" server hisobiga mos kelmasa, buyurtma rad etiladi (narx soxtalashtirilgan
  // yoki brauzerdagi narxlar eskirgan) — mijoz sahifani yangilab qayta urinadi.
  let priced: Awaited<ReturnType<typeof priceOrder>> | null = null;
  if (!isAdmin) {
    priced = await priceOrder(body);
    if ('error' in priced) {
      return Response.json({ ok: false, ...priced }, { status: priced.error === 'price_mismatch' ? 409 : 400 });
    }
    const claimedTotal = money(body.totalPrice);
    if (Math.abs(claimedTotal - priced.total) > 1) {
      return Response.json(
        {
          ok: false,
          error: 'total_mismatch',
          expectedTotal: priced.total,
          claimedTotal,
          promoRejected: priced.promoRejected,
        },
        { status: 409 }
      );
    }
    items = priced.items;
  }

  const row = {
    contract_number: contractNumber,
    customer_name: str(body.customerName, 200),
    pinfl: str(body.pinfl, 20),
    phone: str(body.phone, 30),
    city: str(body.city, 100) || 'Toshkent',
    address: str(body.address, 500),
    total_price: money(body.totalPrice),
    monthly_payment: money(body.monthlyPayment),
    payment_mode: str(body.paymentMode, 40),
    installment_months: Math.max(0, Math.min(60, Math.floor(num(body.installmentMonths)))) || null,
    items,
    scoring_score: num(body.scoringScore) || 750,
    status,
    promo_code: str(body.promoCode, 50),
    discount_amount: money(body.discountAmount),
    cashback_earned: money(body.cashbackEarned),
    cashback_spent: money(body.cashbackSpent),
    updated_at: new Date().toISOString(),
  };

  if (priced) {
    row.total_price = priced.total;
    row.monthly_payment = priced.monthlyPayment;
    row.installment_months = priced.installmentMonths;
    row.promo_code = priced.promoCode;
    row.discount_amount = priced.discountAmount;
    row.cashback_spent = priced.cashbackSpent;
    // Keshbek mukofoti brauzerda hisoblanadi; server uni summaning 10% i bilan cheklaydi
    row.cashback_earned = Math.min(row.cashback_earned, Math.round(priced.total * 0.1));
  }

  if (!isAdmin && (items.length === 0 || row.total_price <= 0)) {
    return Response.json({ ok: false, error: 'invalid_order' }, { status: 400 });
  }

  if (row.payment_mode === 'telegram_bot_user') {
    return Response.json({ ok: false, error: 'invalid_payment_mode' }, { status: 400 });
  }

  const db = getSupabaseAdmin();

  // Mijoz boshqa birovning buyurtmasini ustidan yoza olmasligi uchun faqat INSERT
  const query = isAdmin
    ? db.from('nasiya_orders').upsert([row], { onConflict: 'contract_number' }).select()
    : db.from('nasiya_orders').insert([row]).select();
  const { data, error } = await query;

  if (error) {
    const conflict = error.code === '23505';
    return Response.json({ ok: false, error: conflict ? 'already_exists' : error.message }, { status: conflict ? 409 : 500 });
  }

  // Ombordagi qoldiqni serverda kamaytirish (avval brauzer o'zi yozardi)
  if (!isAdmin || !body?.skipStock) {
    for (const item of items) {
      const productId = str(item?.productId, 100);
      const qty = Math.max(1, Math.min(100, Math.floor(num(item?.quantity) || 1)));
      if (!productId) continue;
      try {
        const { data: p } = await db.from('products').select('stock_count').eq('id', productId).maybeSingle();
        if (p) {
          const left = Math.max(0, num(p.stock_count) - qty);
          await db
            .from('products')
            .update({ stock_count: left, in_stock: left > 0, updated_at: new Date().toISOString() })
            .eq('id', productId);
        }
      } catch (e) {
        console.warn('Qoldiqni yangilashda xatolik:', e);
      }
    }
  }

  return Response.json({ ok: true, data });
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
  const contractNumber = str(body?.contractNumber, 64);
  const status = String(body?.status || '');
  if (!contractNumber || !(STATUSES as readonly string[]).includes(status)) {
    return Response.json({ ok: false, error: 'invalid_input' }, { status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('contract_number', contractNumber);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = requireAdmin(req);
  if (auth instanceof Response) return auth;

  const contractNumber = new URL(req.url).searchParams.get('contractNumber');
  if (!contractNumber) return Response.json({ ok: false }, { status: 400 });

  const { error } = await getSupabaseAdmin().from('nasiya_orders').delete().eq('contract_number', contractNumber);
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

// Buyurtmalar API.
//  GET    — admin: barcha buyurtmalar; ?mine=1 — tizimga kirgan mijozning o'z buyurtmalari
//  POST   — tizimga kirgan mijoz (yoki imzosi tekshirilgan Telegram Mini App foydalanuvchisi):
//           yangi buyurtma. Summa serverda qayta hisoblanadi, nasiya uchun telefon SMS bilan tasdiqlangan
//           bo'lishi shart, keshbek balansdan atomar yechiladi.
//  PATCH  — faqat admin: holatni o'zgartirish
//  DELETE — faqat admin
import { getSession, requireAdmin } from '@/lib/server/session';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';
import { priceOrder } from '@/lib/server/pricing';
import { readPhoneVerifiedToken } from '@/lib/server/otp';
import { verifyTelegramInitData } from '@/lib/server/telegramInitData';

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

// Buyurtma egasi: sayt sessiyasi yoki Telegram Mini App imzosi
function resolveCustomer(
  req: Request,
  body: any
): { sub: string; email: string; via: 'session' | 'telegram' } | null {
  const session = getSession(req);
  if (session) return { sub: session.sub, email: session.email, via: 'session' };
  const tgUser = verifyTelegramInitData(body?.tgInitData);
  if (tgUser) {
    const identifier = (tgUser.username || String(tgUser.id)).toLowerCase();
    return { sub: `tg:${tgUser.id}`, email: `${identifier}@telegram.org`, via: 'telegram' };
  }
  return null;
}

// Jadvalda hali yangi ustunlar bo'lmasa (supabase_tables.sql ishga tushirilmagan) — ularsiz qayta urinish
const OPTIONAL_COLUMNS = ['user_email', 'phone_verified'] as const;
const isMissingColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === 'PGRST204' || /column .* does not exist|Could not find the '.*' column/i.test(error.message || ''));

export async function GET(req: Request) {
  // Mijozning o'z buyurtmalari (qurilmadagi tarix server bilan tiklanadi)
  if (new URL(req.url).searchParams.get('mine') === '1') {
    const session = getSession(req);
    if (!session) return Response.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    const { data, error } = await getSupabaseAdmin()
      .from('nasiya_orders')
      .select('*')
      .eq('user_email', session.email)
      .order('created_at', { ascending: false })
      .limit(200);
    // Ustun hali yo'q bo'lsa — bo'sh ro'yxat (xato emas)
    if (error) return Response.json({ ok: true, data: [] });
    return Response.json({ ok: true, data: data || [] });
  }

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
  if (typeof body.customerName !== 'string' || !body.customerName.trim()) {
    return Response.json({ ok: false, error: 'missing_fields' }, { status: 400 });
  }

  const isAdmin = getSession(req)?.role === 'admin';

  // Mijoz buyurtmasi faqat tizimga kirgan foydalanuvchidan qabul qilinadi
  const customer = isAdmin ? null : resolveCustomer(req, body);
  if (!isAdmin && !customer) {
    return Response.json({ ok: false, error: 'login_required' }, { status: 401 });
  }

  // Nasiya: telefon raqami SMS kod bilan tasdiqlangan bo'lishi shart (Telegram Mini App bundan mustasno —
  // u yerda shaxs Telegram imzosi bilan tasdiqlangan, telefon esa "tasdiqlanmagan" deb belgilanadi)
  // Muhim: istisno faqat mijoz haqiqatan initData imzosi orqali aniqlanganda. Aks holda sayt sessiyasi bor
  // foydalanuvchi body'ga ixtiyoriy "tgInitData" qo'shib SMS tasdiqlashni chetlab o'tishi mumkin edi.
  let phoneVerified = false;
  if (customer && body?.paymentMode === 'installment' && customer.via !== 'telegram') {
    const verified = readPhoneVerifiedToken(body?.phoneVerification, customer.sub, body?.phone);
    if (!verified) return Response.json({ ok: false, error: 'phone_not_verified' }, { status: 400 });
    phoneVerified = verified.real;
  }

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
    // Keshbek: har bir xariddan 1% (serverda hisoblanadi)
    row.cashback_earned = Math.round(priced.total * 0.01);
  }
  const extra: Record<string, unknown> = customer ? { user_email: customer.email, phone_verified: phoneVerified } : {};

  if (!isAdmin && (items.length === 0 || row.total_price <= 0)) {
    return Response.json({ ok: false, error: 'invalid_order' }, { status: 400 });
  }

  if (row.payment_mode === 'telegram_bot_user') {
    return Response.json({ ok: false, error: 'invalid_payment_mode' }, { status: 400 });
  }

  const db = getSupabaseAdmin();

  // 1) Keshbekni yechish — buyurtma yozilishidan OLDIN va atomar (balans yetmasa hech narsa o'zgarmaydi)
  if (customer && row.cashback_spent > 0) {
    const { data: left, error: spendError } = await db.rpc('spend_cashback', {
      p_email: customer.email,
      p_amount: row.cashback_spent,
    });
    if (spendError || left === null || left === undefined) {
      return Response.json({ ok: false, error: 'insufficient_cashback' }, { status: 409 });
    }
  }
  const refundCashback = async () => {
    if (customer && row.cashback_spent > 0) {
      await db.rpc('add_cashback', { p_email: customer.email, p_amount: row.cashback_spent });
    }
  };

  // 2) Buyurtmani yozish. Mijoz boshqa birovning buyurtmasini ustidan yoza olmasligi uchun faqat INSERT
  const write = (r: Record<string, unknown>) =>
    isAdmin
      ? db.from('nasiya_orders').upsert([r], { onConflict: 'contract_number' }).select()
      : db.from('nasiya_orders').insert([r]).select();
  let { data, error } = await write({ ...row, ...extra });
  if (error && isMissingColumn(error)) {
    console.warn("nasiya_orders'da yangi ustunlar yo'q — supabase_tables.sql ni ishga tushiring");
    const fallback: Record<string, unknown> = { ...row, ...extra };
    for (const c of OPTIONAL_COLUMNS) delete fallback[c];
    ({ data, error } = await write(fallback));
  }

  if (error) {
    await refundCashback().catch((e) => console.error('Keshbekni qaytarib bo\'lmadi:', e));
    const conflict = error.code === '23505';
    if (!conflict) console.error('Buyurtmani saqlashda xatolik:', error);
    // Baza xatosi matni faqat administratorga ko'rsatiladi (mijozga ichki tafsilotlar chiqmasin)
    return Response.json(
      { ok: false, error: conflict ? 'already_exists' : isAdmin ? error.message : 'server_error' },
      { status: conflict ? 409 : 500 }
    );
  }

  // 3) Keshbek tarixi, mukofot, promokod hisobi va ombor qoldig'i (buyurtma allaqachon saqlangan —
  //    bu qadamlardagi xato buyurtmani bekor qilmaydi, faqat logga yoziladi)
  let cashbackBalance: number | null = null;
  if (customer && priced) {
    try {
      const now = Date.now();
      const txs: Record<string, unknown>[] = [];
      if (row.cashback_spent > 0) {
        txs.push({ id: `cb-${contractNumber}-spent`, order_id: contractNumber, user_email: customer.email, type: 'spent',
          amount: row.cashback_spent, description: `${contractNumber} buyurtmada keshbek ishlatildi` });
      }
      if (row.cashback_earned > 0) {
        const { data: bal } = await db.rpc('add_cashback', { p_email: customer.email, p_amount: row.cashback_earned });
        if (typeof bal === 'number' || typeof bal === 'string') cashbackBalance = Number(bal);
        txs.push({ id: `cb-${contractNumber}-earned`, order_id: contractNumber, user_email: customer.email, type: 'earned',
          amount: row.cashback_earned, description: `${contractNumber} xarididan 1% keshbek`, created_at: new Date(now + 1).toISOString() });
      }
      if (txs.length) await db.from('cashback_transactions').insert(txs);
      if (cashbackBalance === null) {
        const { data: prof } = await db.from('user_profiles').select('cashback_balance').eq('email', customer.email).maybeSingle();
        if (prof) cashbackBalance = num(prof.cashback_balance);
      }
    } catch (e) {
      console.warn('Keshbek yozuvlarida xatolik:', e);
    }
    if (priced.promoCode) {
      await db.rpc('increment_promo_usage', { p_code: priced.promoCode }).then(undefined, () => {});
    }
  }

  if (!isAdmin || !body?.skipStock) {
    for (const item of items) {
      const productId = str(item?.productId, 100);
      const qty = Math.max(1, Math.min(100, Math.floor(num(item?.quantity) || 1)));
      if (!productId) continue;
      const { error: stockError } = await db.rpc('decrement_stock', { p_id: productId, p_qty: qty });
      if (stockError && stockError.code !== 'PGRST202') console.warn('Qoldiqni yangilashda xatolik:', stockError.message);
    }
  }

  return Response.json({ ok: true, data, cashbackBalance, phoneVerified });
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

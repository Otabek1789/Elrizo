// FAQAT SERVERDA (to'lov webhook'lari) ishlatiladi
import { getSupabaseAdmin } from './server/supabaseAdmin';

async function updateOrderStatusInSupabase(contractNumber: string, status: string): Promise<boolean> {
  const { error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('contract_number', contractNumber);
  return !error;
}

/**
 * To'lov qaytarilganda (Payme CancelTransaction, state 2 -> -2) buyurtma endi "to'langan" emas.
 * Faqat hozir "paid" bo'lgan buyurtma "cancelled" ga o'tkaziladi (admin qo'lda o'zgartirgan holat buzilmaydi).
 * Xato bo'lsa tashlanadi — to'lov tizimi so'rovni qayta yuboradi.
 */
export async function markOrderRefunded(contractNumber: string): Promise<void> {
  if (!contractNumber) return;
  const { error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('contract_number', contractNumber)
    .eq('status', 'paid');
  if (error) throw new Error(`Buyurtma holatini qaytarib bo'lmadi: ${contractNumber}: ${error.message}`);
}

export interface PaymentTransaction {
  id: string; // Internal ID or provider transaction ID
  provider: 'payme' | 'click' | 'uzumpay';
  providerTransId: string;
  orderId: string;
  contractNumber: string;
  amount: number; // in UZS (so'm)
  amountTiyin?: number; // Payme yuborgan aniq summa (tiyin)
  state: number; // Provider specific state
  status: 'pending' | 'completed' | 'cancelled' | 'failed';
  createdAt: number;
  performedAt?: number;
  cancelledAt?: number;
  reason?: number | string;
}

// Tranzaksiyalar Supabase'dagi payment_transactions jadvalida saqlanadi (supabase_payments.sql).
// Jadval hali yaratilmagan bo'lsa (yoki service_role kaliti yo'q bo'lsa), o'tish davrida
// eski usul — server xotirasi — ishlatiladi, shunda to'lovlar umuman to'xtab qolmaydi.
const TABLE = 'payment_transactions';
const transactionCache = new Map<string, PaymentTransaction>();
let warnedFallback = false;

type DbError = { code?: string; message?: string };

// "Jadval yo'q" yoki "ruxsat yo'q" bo'lsa xotiraga o'tamiz. Boshqa xatolar (tarmoq va h.k.) tashlanadi,
// shunda to'lov tizimi so'rovni qayta yuboradi va holat ikkiga bo'linib ketmaydi.
function isUnavailable(error: DbError | null): boolean {
  if (!error) return false;
  if (['42P01', 'PGRST205', '42501'].includes(error.code || '')) return true;
  return /does not exist|schema cache|permission denied/i.test(error.message || '');
}

function handleDbError(error: DbError): void {
  if (!isUnavailable(error)) throw new Error(`To'lov jadvali xatosi: ${error.message}`);
  if (!warnedFallback) {
    console.warn(
      `payment_transactions jadvali mavjud emas yoki ruxsat yo'q (${error.code || error.message}). ` +
        'Tranzaksiyalar vaqtincha xotirada saqlanmoqda — supabase_payments.sql ni ishga tushiring.'
    );
    warnedFallback = true;
  }
}

type Row = {
  provider: PaymentTransaction['provider'];
  provider_trans_id: string;
  contract_number: string;
  amount: number;
  amount_tiyin: number | null;
  state: number;
  status: PaymentTransaction['status'];
  reason: string | null;
  created_at_ms: number;
  performed_at_ms: number | null;
  cancelled_at_ms: number | null;
};

function toRow(tx: PaymentTransaction) {
  return {
    provider: tx.provider,
    provider_trans_id: String(tx.providerTransId),
    contract_number: tx.contractNumber,
    amount: Math.round(Number(tx.amount) || 0),
    amount_tiyin: tx.amountTiyin != null ? Math.round(tx.amountTiyin) : null,
    state: tx.state,
    status: tx.status,
    reason: tx.reason != null ? String(tx.reason) : null,
    created_at_ms: tx.createdAt,
    performed_at_ms: tx.performedAt ?? null,
    cancelled_at_ms: tx.cancelledAt ?? null,
    updated_at: new Date().toISOString(),
  };
}

function fromRow(r: Row): PaymentTransaction {
  // Payme reason'ni raqam sifatida kutadi
  const reason = r.reason != null && /^-?\d+$/.test(r.reason) ? Number(r.reason) : r.reason ?? undefined;
  return {
    id: r.provider_trans_id,
    provider: r.provider,
    providerTransId: r.provider_trans_id,
    orderId: r.contract_number,
    contractNumber: r.contract_number,
    amount: Number(r.amount),
    amountTiyin: r.amount_tiyin != null ? Number(r.amount_tiyin) : undefined,
    state: r.state,
    status: r.status,
    createdAt: Number(r.created_at_ms),
    performedAt: r.performed_at_ms != null ? Number(r.performed_at_ms) : undefined,
    cancelledAt: r.cancelled_at_ms != null ? Number(r.cancelled_at_ms) : undefined,
    reason,
  };
}

export async function saveTransaction(tx: PaymentTransaction): Promise<void> {
  // Avval bazadagi buyurtma holatini yangilaymiz. Muvaffaqiyatsiz bo'lsa xato tashlanadi va
  // tranzaksiya "completed" deb yozilmaydi — aks holda to'lov tizimi qayta urinishda "allaqachon bajarilgan"
  // javobini olib, buyurtma esa hech qachon "paid" bo'lmay qolardi.
  if (tx.status === 'completed') {
    let ok = false;
    try {
      ok = await updateOrderStatusInSupabase(tx.contractNumber, 'paid');
    } catch (err) {
      console.error('Failed to save transaction to Supabase:', err);
    }
    if (!ok) {
      throw new Error(`Buyurtma holatini "paid" ga o'zgartirib bo'lmadi: ${tx.contractNumber}`);
    }
  }

  const { error } = await getSupabaseAdmin()
    .from(TABLE)
    .upsert(toRow(tx), { onConflict: 'provider,provider_trans_id' });
  if (error) handleDbError(error);

  // Xotiradagi nusxa faqat jadval mavjud bo'lmagan o'tish davrida o'qiladi
  const copy = { ...tx };
  transactionCache.set(String(tx.providerTransId), copy);
  transactionCache.set(`order_${tx.contractNumber}`, copy);
}

// Har doim yangi obyekt qaytariladi: chaqiruvchi uni o'zgartirsa ham, saveTransaction
// muvaffaqiyatli tugamaguncha saqlangan holat o'zgarmaydi.
export async function findTransactionByProviderId(
  providerTransId: string,
  provider?: PaymentTransaction['provider']
): Promise<PaymentTransaction | null> {
  if (!providerTransId) return null;
  let query = getSupabaseAdmin().from(TABLE).select('*').eq('provider_trans_id', String(providerTransId));
  if (provider) query = query.eq('provider', provider);
  const { data, error } = await query.limit(1).maybeSingle();

  if (error) {
    handleDbError(error);
    const cached = transactionCache.get(String(providerTransId));
    return cached && (!provider || cached.provider === provider) ? { ...cached } : null;
  }
  return data ? fromRow(data as Row) : null;
}

// Shartnoma bo'yicha eng oxirgi tranzaksiya
export async function findTransactionByContractNumber(
  contractNumber: string,
  provider?: PaymentTransaction['provider']
): Promise<PaymentTransaction | null> {
  if (!contractNumber) return null;
  let query = getSupabaseAdmin().from(TABLE).select('*').eq('contract_number', contractNumber);
  if (provider) query = query.eq('provider', provider);
  const { data, error } = await query.order('created_at_ms', { ascending: false }).limit(1).maybeSingle();

  if (error) {
    handleDbError(error);
    const cached = transactionCache.get(`order_${contractNumber}`);
    return cached && (!provider || cached.provider === provider) ? { ...cached } : null;
  }
  return data ? fromRow(data as Row) : null;
}

// Payme GetStatement: berilgan vaqt oralig'ida yaratilgan tranzaksiyalar
export async function listTransactionsByPeriod(
  provider: PaymentTransaction['provider'],
  fromMs: number,
  toMs: number
): Promise<PaymentTransaction[]> {
  const { data, error } = await getSupabaseAdmin()
    .from(TABLE)
    .select('*')
    .eq('provider', provider)
    .gte('created_at_ms', fromMs)
    .lte('created_at_ms', toMs)
    .order('created_at_ms', { ascending: true });

  if (error) {
    handleDbError(error);
    const byId = new Map<string, PaymentTransaction>();
    transactionCache.forEach((tx, key) => {
      if (key.startsWith('order_')) return;
      if (tx.provider === provider && tx.createdAt >= fromMs && tx.createdAt <= toMs) byId.set(key, { ...tx });
    });
    return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt);
  }
  return (data || []).map((r) => fromRow(r as Row));
}

export async function findOrderByContract(contractNumber: string): Promise<{
  exists: boolean;
  contractNumber: string;
  amount: number;
  customerName?: string;
  phone?: string;
  status?: string;
} | null> {
  if (!contractNumber) return null;
  const { data, error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .select('*')
    .eq('contract_number', contractNumber)
    .limit(1)
    .maybeSingle();

  // Vaqtinchalik baza xatosida "buyurtma topilmadi" deb qat'iy rad etmaymiz — xato tashlanadi,
  // webhook "ichki xato" qaytaradi va to'lov tizimi so'rovni qayta yuboradi
  if (error && !isUnavailable(error)) {
    throw new Error(`Buyurtmani o'qib bo'lmadi: ${error.message}`);
  }

  try {
    if (error || !data) {
      // Buyurtma topilmasa — shu shartnoma bo'yicha saqlangan tranzaksiyaga qaraymiz
      const cachedTx = await findTransactionByContractNumber(contractNumber).catch(() => null);
      if (cachedTx) {
        return {
          exists: true,
          contractNumber,
          amount: cachedTx.amount,
          status: cachedTx.status,
        };
      }
      return null;
    }

    return {
      exists: true,
      contractNumber: data.contract_number,
      amount: Number(data.total_price) || 0,
      customerName: data.customer_name,
      phone: data.phone,
      status: data.status,
    };
  } catch {
    return null;
  }
}

/**
 * Send Payment notification to Telegram Admin Bot (@elrizo_bot)
 */
export async function sendTelegramPaymentNotification(params: {
  provider: 'Payme' | 'Click' | 'Uzum Pay';
  contractNumber: string;
  amount: number;
  customerName?: string;
  phone?: string;
}): Promise<void> {
  const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
  const ADMIN_CHAT_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '7373118052';
  if (!BOT_TOKEN) {
    console.error('TELEGRAM_BOT_TOKEN sozlanmagan: to\'lov bildirishnomasi yuborilmadi');
    return;
  }

  // Mijoz kiritgan matnlar HTML parse_mode'ni buzmasligi uchun ekranlanadi
  const esc = (v: unknown) =>
    String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const formattedAmount = params.amount.toLocaleString('uz-UZ') + " so'm";
  const text = `💰 <b>YANGI TO'LOV QABUL QILINDI!</b> ⚡

💳 <b>To'lov tizimi:</b> ${params.provider}
📦 <b>Buyurtma / Shartnoma:</b> <code>${esc(params.contractNumber)}</code>
💵 <b>To'langan summa:</b> <b>${formattedAmount}</b>
👤 <b>Mijoz:</b> ${esc(params.customerName || 'Hurmatli mijoz')}
📞 <b>Telefon:</b> ${esc(params.phone || 'Noma\'lum')}
⏰ <b>Vaqti:</b> ${new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}
✅ <b>Holati:</b> TO'LANDI (Muvaffaqiyatli)`;

  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: ADMIN_CHAT_ID,
        text,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              { text: "📊 Admin panelga o'tish", url: "https://elrizonasiya.vercel.app/admin" }
            ]
          ]
        }
      }),
    });
  } catch (err) {
    console.error('Telegram payment notification error:', err);
  }
}

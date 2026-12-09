// FAQAT SERVERDA (to'lov webhook'lari) ishlatiladi
import { getSupabaseAdmin } from './server/supabaseAdmin';

async function updateOrderStatusInSupabase(contractNumber: string, status: string): Promise<boolean> {
  const { error } = await getSupabaseAdmin()
    .from('nasiya_orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('contract_number', contractNumber);
  return !error;
}

export interface PaymentTransaction {
  id: string; // Internal ID or provider transaction ID
  provider: 'payme' | 'click' | 'uzumpay';
  providerTransId: string;
  orderId: string;
  contractNumber: string;
  amount: number; // in UZS (so'm)
  state: number; // Provider specific state
  status: 'pending' | 'completed' | 'cancelled' | 'failed';
  createdAt: number;
  performedAt?: number;
  cancelledAt?: number;
  reason?: number | string;
}

// In-memory fallback cache for fast serverless transaction tracking
const transactionCache = new Map<string, PaymentTransaction>();

export async function saveTransaction(tx: PaymentTransaction): Promise<void> {
  // Avval bazadagi buyurtma holatini yangilaymiz. Muvaffaqiyatsiz bo'lsa xato tashlanadi va
  // keshga "completed" yozilmaydi — aks holda to'lov tizimi qayta urinishda "allaqachon bajarilgan"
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

  const copy = { ...tx };
  transactionCache.set(tx.providerTransId, copy);
  transactionCache.set(`order_${tx.contractNumber}`, copy);
}

// Keshdagi obyektning nusxasi qaytariladi: chaqiruvchi uni o'zgartirsa ham, saveTransaction
// muvaffaqiyatli tugamaguncha keshdagi holat o'zgarmaydi.
export async function findTransactionByProviderId(
  providerTransId: string
): Promise<PaymentTransaction | null> {
  if (!providerTransId) return null;
  const cached = transactionCache.get(String(providerTransId));
  return cached ? { ...cached } : null;
}

export async function findTransactionByContractNumber(
  contractNumber: string
): Promise<PaymentTransaction | null> {
  const cached = transactionCache.get(`order_${contractNumber}`);
  return cached ? { ...cached } : null;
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
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('nasiya_orders')
      .select('*')
      .eq('contract_number', contractNumber)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      // Check cache fallback
      const cachedTx = transactionCache.get(`order_${contractNumber}`);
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

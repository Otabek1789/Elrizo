// Click Merchant API (Prepare & Complete)
// Official integration endpoint for ELRIZO NASIYA SAVDO
import crypto from 'crypto';
import {
  findOrderByContract,
  findTransactionByProviderId,
  saveTransaction,
  sendTelegramPaymentNotification,
  PaymentTransaction,
} from '@/lib/paymentStorage';

export const dynamic = 'force-dynamic';

// Maxfiy kalit FAQAT serverda (NEXT_PUBLIC_ bo'lsa brauzerga chiqib ketadi)
const CLICK_SECRET_KEY = process.env.CLICK_SECRET_KEY || '';

function md5(str: string): string {
  return crypto.createHash('md5').update(str).digest('hex');
}

/** Click summasi (so'm, masalan "1000.00") buyurtma summasiga aynan tengmi (tiyin aniqligida) */
function amountMatches(expectedSom: number, actualSom: number): boolean {
  const expected = Math.round(Number(expectedSom) * 100);
  return expected > 0 && Number.isFinite(actualSom) && Math.round(actualSom * 100) === expected;
}

export async function POST(req: Request) {
  let body: any = {};

  // Click can send JSON or application/x-www-form-urlencoded
  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      body = await req.json();
    } catch {}
  } else {
    try {
      const formData = await req.formData();
      formData.forEach((value, key) => {
        body[key] = value.toString();
      });
    } catch {
      try {
        const text = await req.text();
        const params = new URLSearchParams(text);
        params.forEach((value, key) => {
          body[key] = value;
        });
      } catch {}
    }
  }

  const click_trans_id = String(body.click_trans_id || '');
  const service_id = String(body.service_id || '');
  const click_paydoc_id = String(body.click_paydoc_id || '');
  const merchant_trans_id = String(body.merchant_trans_id || '');
  // Imzo uchun Click yuborgan summa satri o'zgarishsiz ishlatiladi (masalan "1000.00")
  const amountRaw = String(body.amount ?? '');
  const amount = Number(amountRaw) || 0;
  const merchant_prepare_id = String(body.merchant_prepare_id || '');
  const action = Number(body.action); // 0 = Prepare, 1 = Complete
  const error = Number(body.error) || 0;
  const error_note = String(body.error_note || '');
  const sign_time = String(body.sign_time || '');
  const sign_string = String(body.sign_string || '').toLowerCase();

  // 1. MD5 imzo tekshiruvi — kalit sozlanmagan bo'lsa so'rov RAD etiladi
  if (!CLICK_SECRET_KEY) {
    console.error("CLICK_SECRET_KEY sozlanmagan: Click so'rovi rad etildi");
    return Response.json({ error: -1, error_note: 'SIGN CHECK FAILED' });
  }

  // Complete (action=1) imzosiga merchant_prepare_id ham kiradi (Click hujjatlari bo'yicha)
  const rawSign =
    action === 1
      ? `${click_trans_id}${service_id}${CLICK_SECRET_KEY}${merchant_trans_id}${merchant_prepare_id}${amountRaw}${action}${sign_time}`
      : `${click_trans_id}${service_id}${CLICK_SECRET_KEY}${merchant_trans_id}${amountRaw}${action}${sign_time}`;
  const calculatedSign = md5(rawSign).toLowerCase();

  // Vaqtga bog'liq bo'lmagan solishtirish
  const signA = Buffer.from(calculatedSign);
  const signB = Buffer.from(sign_string);
  if (!sign_string || signA.length !== signB.length || !crypto.timingSafeEqual(signA, signB)) {
    return Response.json({
      error: -1,
      error_note: 'SIGN CHECK FAILED',
    });
  }

  // If Click reports an error from their side
  if (error < 0) {
    // Click tomonida to'lov amalga oshmadi: kutilayotgan tranzaksiyani bekor qilamiz
    try {
      const pendingTx = await findTransactionByProviderId(click_trans_id, 'click');
      if (pendingTx && pendingTx.status === 'pending') {
        await saveTransaction({ ...pendingTx, status: 'cancelled', state: -1, cancelledAt: Date.now() });
      }
    } catch (e) {
      console.warn('Click: tranzaksiyani bekor qilishda xatolik:', e);
    }
    return Response.json({
      error: -9,
      error_note: 'Transaction cancelled by Click',
    });
  }

  const now = Date.now();

  try {
    // 2. Action 0: Prepare
    if (action === 0) {
      // Bazada yo'q buyurtma (shu jumladan ELR-PAY-...) uchun to'lov qabul qilinmaydi: summani tekshirib bo'lmaydi
      const order = await findOrderByContract(merchant_trans_id);

      if (!order) {
        return Response.json({
          error: -5,
          error_note: 'Order not found',
        });
      }

      if (!amountMatches(order.amount, amount)) {
        return Response.json({
          error: -2,
          error_note: 'Incorrect amount',
        });
      }

      if (order.status === 'paid') {
        return Response.json({ error: -4, error_note: 'Already paid' });
      }
      if (order.status === 'cancelled') {
        return Response.json({ error: -9, error_note: 'Order cancelled' });
      }

      const existingTx = await findTransactionByProviderId(click_trans_id, 'click');
      if (existingTx && existingTx.status === 'completed') {
        return Response.json({
          error: -4,
          error_note: 'Already paid',
        });
      }
      // Bekor qilingan tranzaksiyani qayta "pending" holatiga qaytarmaymiz
      if (existingTx && existingTx.status === 'cancelled') {
        return Response.json({ error: -9, error_note: 'Transaction cancelled' });
      }

      // Click hujjatlari: merchant_prepare_id — butun son. Complete bosqichida shu qiymat tekshiriladi.
      const prepareId = existingTx ? existingTx.createdAt : now;
      const newTx: PaymentTransaction = {
        id: click_trans_id,
        provider: 'click',
        providerTransId: click_trans_id,
        orderId: merchant_trans_id,
        contractNumber: merchant_trans_id,
        amount,
        state: 0,
        status: 'pending',
        createdAt: prepareId,
      };

      await saveTransaction(newTx);

      return Response.json({
        click_trans_id: Number(click_trans_id) || click_trans_id,
        merchant_trans_id,
        merchant_prepare_id: prepareId,
        error: 0,
        error_note: 'Success',
      });
    }

    // 3. Action 1: Complete
    if (action === 1) {
      let tx = await findTransactionByProviderId(click_trans_id, 'click');

      if (tx) {
        // Complete aynan shu Prepare'ga tegishli bo'lishi kerak (Click: -6 "Transaction does not exist")
        const validPrepareIds = [String(tx.createdAt), `prep_${tx.createdAt}`];
        if (!validPrepareIds.includes(merchant_prepare_id) || tx.contractNumber !== merchant_trans_id) {
          return Response.json({ error: -6, error_note: 'Transaction does not exist' });
        }
      } else {
        // Prepare xotira rejimida boshqa serverless instansiyada saqlangan bo'lishi mumkin (imzo tekshirilgan)
        tx = {
          id: click_trans_id,
          provider: 'click',
          providerTransId: click_trans_id,
          orderId: merchant_trans_id,
          contractNumber: merchant_trans_id,
          amount,
          state: 0,
          status: 'pending',
          createdAt: now,
        };
      }

      if (!amountMatches(tx.amount, amount)) {
        return Response.json({ error: -2, error_note: 'Incorrect amount' });
      }

      // Prepare boshqa serverless instansiyada bajarilgan bo'lishi mumkin — buyurtma va summani qayta tekshiramiz
      const order = await findOrderByContract(merchant_trans_id);
      if (!order) {
        return Response.json({ error: -5, error_note: 'Order not found' });
      }
      if (!amountMatches(order.amount, amount)) {
        return Response.json({ error: -2, error_note: 'Incorrect amount' });
      }

      // Kutish vaqtida parallel so'rov tranzaksiyani yakunlagan bo'lishi mumkin
      tx = (await findTransactionByProviderId(click_trans_id, 'click')) || tx;

      if (tx.status === 'cancelled') {
        return Response.json({ error: -9, error_note: 'Transaction cancelled' });
      }
      if (tx.status !== 'completed' && order.status === 'cancelled') {
        return Response.json({ error: -9, error_note: 'Order cancelled' });
      }

      if (tx.status === 'completed') {
        return Response.json({
          click_trans_id: Number(click_trans_id) || click_trans_id,
          merchant_trans_id,
          merchant_confirm_id: tx.performedAt || now,
          error: 0,
          error_note: 'Already confirmed',
        });
      }

      tx.status = 'completed';
      tx.state = 1;
      tx.performedAt = now;
      await saveTransaction(tx);

      // Telegram orqali adminga xabar yuborish
      await sendTelegramPaymentNotification({
        provider: 'Click',
        contractNumber: merchant_trans_id,
        amount,
        customerName: order?.customerName,
        phone: order?.phone,
      });

      return Response.json({
        click_trans_id: Number(click_trans_id) || click_trans_id,
        merchant_trans_id,
        merchant_confirm_id: now,
        error: 0,
        error_note: 'Success',
      });
    }

    return Response.json({
      error: -3,
      error_note: 'Action not found',
    });
  } catch (err: any) {
    console.error('Click error:', err);
    return Response.json({
      error: -8,
      error_note: 'Internal server error',
    });
  }
}

export async function GET() {
  return Response.json({
    ok: true,
    service: 'ELRIZO Click Merchant Webhook API',
    endpoint: 'https://elrizonasiya.vercel.app/api/payment/click',
    docs: 'https://docs.click.uz/',
    status: 'ACTIVE',
  });
}

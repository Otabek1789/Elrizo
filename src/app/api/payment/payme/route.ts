// Payme Merchant API (Subscribe / JSON-RPC 2.0)
// Official integration endpoint for ELRIZO NASIYA SAVDO
import crypto from 'crypto';
import {
  findOrderByContract,
  findTransactionByContractNumber,
  findTransactionByProviderId,
  listTransactionsByPeriod,
  markOrderRefunded,
  saveTransaction,
  sendTelegramPaymentNotification,
  PaymentTransaction,
} from '@/lib/paymentStorage';

export const dynamic = 'force-dynamic';

// Maxfiy kalit FAQAT serverda (NEXT_PUBLIC_ bo'lsa brauzerga chiqib ketadi)
const PAYME_KEY = process.env.PAYME_KEY || '';
// Payme talabi: 12 soat ichida bajarilmagan tranzaksiya bekor qilinadi
const TRANSACTION_TIMEOUT_MS = 12 * 60 * 60 * 1000;

function paymeError(id: any, code: number, message: string, data?: string) {
  return Response.json({
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message: {
        uz: message,
        ru: message,
        en: message,
      },
      data,
    },
  });
}

/** Buyurtma summasi (so'm) Payme yuborgan summaga (tiyin) aynan tengmi. Payme talabi: aniq moslik. */
function amountMatches(orderAmountSom: number, amountTiyin: number): boolean {
  const expected = Math.round(Number(orderAmountSom) * 100);
  return expected > 0 && Number.isInteger(amountTiyin) && expected === amountTiyin;
}

function verifyPaymeAuth(req: Request): boolean {
  if (!PAYME_KEY) {
    // Kalit sozlanmagan bo'lsa hech qanday so'rovga ruxsat berilmaydi
    console.error("PAYME_KEY sozlanmagan: Payme so'rovi rad etildi");
    return false;
  }

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Basic ')) {
    return false;
  }

  try {
    const encoded = authHeader.replace('Basic ', '').trim();
    const decoded = Buffer.from(encoded, 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep < 0) return false;
    const login = decoded.slice(0, sep);
    const key = decoded.slice(sep + 1);
    // Vaqtga bog'liq bo'lmagan solishtirish (timing attack'dan himoya)
    const a = crypto.createHash('sha256').update(key).digest();
    const b = crypto.createHash('sha256').update(PAYME_KEY).digest();
    return login === 'Paycom' && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return paymeError(null, -32700, 'Parse error');
  }

  const { method, params, id } = body || {};

  // 1. Auth check
  if (!verifyPaymeAuth(req)) {
    return paymeError(id, -32504, 'Yetarli ruxsat mavjud emas (Auth failed)');
  }

  const now = Date.now();

  try {
    switch (method) {
      // 1. CheckPerformTransaction: Tekshirish (buyurtma bormi, summa to'g'rimi)
      case 'CheckPerformTransaction': {
        const orderId = String(params?.account?.order_id || params?.account?.contractNumber || '');
        const amountInTiyin = Number(params?.amount) || 0;

        if (!orderId) {
          return paymeError(id, -31050, 'Buyurtma kodi topilmadi', 'order_id');
        }
        if (amountInTiyin <= 0) {
          return paymeError(id, -31001, "Summa noto'g'ri", 'amount');
        }

        // Bazada yo'q buyurtma (shu jumladan ELR-PAY-...) uchun to'lov qabul qilinmaydi: summani tekshirib bo'lmaydi
        const order = await findOrderByContract(orderId);
        if (!order) {
          return paymeError(id, -31050, 'Buyurtma topilmadi', 'order_id');
        }

        if (!amountMatches(order.amount, amountInTiyin)) {
          return paymeError(id, -31001, 'Summa mos kelmadi', 'amount');
        }

        if (order.status === 'paid' || order.status === 'cancelled') {
          return paymeError(id, -31050, "Buyurtma to'lov uchun mavjud emas", 'order_id');
        }

        return Response.json({
          jsonrpc: '2.0',
          id,
          result: {
            allow: true,
            detail: {
              receipt_type: 0,
              items: [
                {
                  title: `ELRIZO Buyurtma ${orderId}`,
                  price: amountInTiyin,
                  count: 1,
                  code: '010101',
                  units: 1,
                  vat_percent: 0,
                  package_code: '000000',
                },
              ],
            },
          },
        });
      }

      // 2. CreateTransaction: Tranzaksiya yaratish (state: 1)
      case 'CreateTransaction': {
        const paymeTransId = params?.id ? String(params.id) : '';
        const orderId = String(params?.account?.order_id || params?.account?.contractNumber || '');
        const amountInTiyin = Number(params?.amount) || 0;
        const amountInSom = Math.round(amountInTiyin / 100);

        let tx = await findTransactionByProviderId(paymeTransId, 'payme');

        if (tx) {
          if (tx.state !== 1) {
            return paymeError(id, -31008, 'Tranzaksiya holati noto\'g\'ri');
          }
          if (now - tx.createdAt > TRANSACTION_TIMEOUT_MS) {
            tx.state = -1;
            tx.status = 'cancelled';
            tx.cancelledAt = now;
            tx.reason = 4; // timeout
            await saveTransaction(tx);
            return paymeError(id, -31008, "Tranzaksiya muddati o'tgan");
          }
          return Response.json({
            jsonrpc: '2.0',
            id,
            result: {
              create_time: tx.createdAt,
              transaction: tx.providerTransId,
              state: tx.state,
            },
          });
        }

        if (!paymeTransId) {
          return paymeError(id, -31003, 'Tranzaksiya ID topilmadi');
        }

        if (!orderId) {
          return paymeError(id, -31050, 'Buyurtma kodi topilmadi', 'order_id');
        }
        if (amountInTiyin <= 0) {
          return paymeError(id, -31001, "Summa noto'g'ri", 'amount');
        }

        const order = await findOrderByContract(orderId);
        if (!order) {
          return paymeError(id, -31050, 'Buyurtma topilmadi', 'order_id');
        }

        if (!amountMatches(order.amount, amountInTiyin)) {
          return paymeError(id, -31001, 'Summa mos kelmadi', 'amount');
        }

        if (order.status === 'paid' || order.status === 'cancelled') {
          return paymeError(id, -31050, "Buyurtma to'lov uchun mavjud emas", 'order_id');
        }

        // Payme talabi: bitta buyurtma uchun bir vaqtda faqat bitta kutilayotgan tranzaksiya bo'lishi mumkin
        const pendingForOrder = await findTransactionByContractNumber(orderId, 'payme');
        if (
          pendingForOrder &&
          pendingForOrder.provider === 'payme' &&
          pendingForOrder.state === 1 &&
          pendingForOrder.providerTransId !== paymeTransId &&
          now - pendingForOrder.createdAt <= TRANSACTION_TIMEOUT_MS
        ) {
          return paymeError(id, -31099, "Buyurtma bo'yicha boshqa tranzaksiya kutilmoqda", 'order_id');
        }

        const newTx: PaymentTransaction = {
          id: paymeTransId,
          provider: 'payme',
          providerTransId: paymeTransId,
          orderId: orderId,
          contractNumber: orderId,
          amount: amountInSom,
          amountTiyin: amountInTiyin,
          state: 1,
          status: 'pending',
          createdAt: now,
        };

        await saveTransaction(newTx);

        return Response.json({
          jsonrpc: '2.0',
          id,
          result: {
            create_time: newTx.createdAt,
            transaction: newTx.providerTransId,
            state: newTx.state,
          },
        });
      }

      // 3. PerformTransaction: To'lovni yakunlash (state: 2) -> Mijoz kartasidan pul yechildi!
      case 'PerformTransaction': {
        const paymeTransId = params?.id;
        const tx = await findTransactionByProviderId(paymeTransId, 'payme');

        if (!tx) {
          return paymeError(id, -31003, 'Tranzaksiya topilmadi');
        }

        if (tx.state === 1 && now - tx.createdAt > TRANSACTION_TIMEOUT_MS) {
          tx.state = -1;
          tx.status = 'cancelled';
          tx.cancelledAt = now;
          tx.reason = 4; // timeout
          await saveTransaction(tx);
          return paymeError(id, -31008, "Tranzaksiya muddati o'tgan");
        }

        if (tx.state === 1) {
          // Tranzaksiya yaratilgandan keyin admin buyurtmani bekor qilgan bo'lishi mumkin.
          // ("paid" bu yerda rad etilmaydi: oldingi Perform buyurtmani "paid" qilib, tranzaksiyani
          // saqlashda yiqilgan bo'lsa, Payme'ning qayta urinishi muvaffaqiyatli tugashi kerak.)
          const order = await findOrderByContract(tx.contractNumber);
          if (!order || order.status === 'cancelled') {
            return paymeError(id, -31008, "Buyurtma to'lov uchun mavjud emas");
          }

          tx.state = 2;
          tx.status = 'completed';
          tx.performedAt = now;

          await saveTransaction(tx);

          // Telegram orqali adminga xabar yuborish
          await sendTelegramPaymentNotification({
            provider: 'Payme',
            contractNumber: tx.contractNumber,
            amount: tx.amount,
            customerName: order?.customerName,
            phone: order?.phone,
          });

          return Response.json({
            jsonrpc: '2.0',
            id,
            result: {
              transaction: tx.providerTransId,
              perform_time: tx.performedAt,
              state: tx.state,
            },
          });
        }

        if (tx.state === 2) {
          return Response.json({
            jsonrpc: '2.0',
            id,
            result: {
              transaction: tx.providerTransId,
              perform_time: tx.performedAt,
              state: tx.state,
            },
          });
        }

        return paymeError(id, -31008, 'Tranzaksiya bajarilmadi');
      }

      // 4. CancelTransaction: Bekor qilish (state: -1 yoki -2)
      case 'CancelTransaction': {
        const paymeTransId = params?.id ? String(params.id) : '';
        // Payme sababni raqam (1..10) sifatida yuboradi
        const reasonNum = Number(params?.reason);
        const reason = Number.isInteger(reasonNum) ? reasonNum : undefined;
        const tx = await findTransactionByProviderId(paymeTransId, 'payme');

        if (!tx) {
          return paymeError(id, -31003, 'Tranzaksiya topilmadi');
        }

        if (tx.state === 1) {
          tx.state = -1;
          tx.status = 'cancelled';
          tx.cancelledAt = now;
          tx.reason = reason;
          await saveTransaction(tx);
        } else if (tx.state === 2) {
          // Pul qaytarilmoqda: buyurtma endi "to'langan" emas (xato bo'lsa — tashlanadi, Payme qayta yuboradi)
          await markOrderRefunded(tx.contractNumber);
          tx.state = -2;
          tx.status = 'cancelled';
          tx.cancelledAt = now;
          tx.reason = reason;
          await saveTransaction(tx);
        }

        return Response.json({
          jsonrpc: '2.0',
          id,
          result: {
            transaction: tx.providerTransId,
            cancel_time: tx.cancelledAt,
            state: tx.state,
          },
        });
      }

      // 5. CheckTransaction: Holatini tekshirish
      case 'CheckTransaction': {
        const paymeTransId = params?.id;
        const tx = await findTransactionByProviderId(paymeTransId, 'payme');

        if (!tx) {
          return paymeError(id, -31003, 'Tranzaksiya topilmadi');
        }

        return Response.json({
          jsonrpc: '2.0',
          id,
          result: {
            create_time: tx.createdAt,
            perform_time: tx.performedAt || 0,
            cancel_time: tx.cancelledAt || 0,
            transaction: tx.providerTransId,
            state: tx.state,
            reason: tx.reason || null,
          },
        });
      }

      // 6. GetStatement
      case 'GetStatement': {
        const from = Number(params?.from);
        const to = Number(params?.to);
        if (!Number.isFinite(from) || !Number.isFinite(to) || from > to) {
          return paymeError(id, -32600, "Vaqt oralig'i noto'g'ri");
        }
        const txs = await listTransactionsByPeriod('payme', from, to);
        return Response.json({
          jsonrpc: '2.0',
          id,
          result: {
            transactions: txs.map((tx) => ({
              id: tx.providerTransId,
              time: tx.createdAt,
              amount: tx.amountTiyin ?? tx.amount * 100,
              account: { order_id: tx.contractNumber },
              create_time: tx.createdAt,
              perform_time: tx.performedAt || 0,
              cancel_time: tx.cancelledAt || 0,
              transaction: tx.providerTransId,
              state: tx.state,
              reason: tx.reason ?? null,
            })),
          },
        });
      }

      default:
        return paymeError(id, -32601, 'Method not found');
    }
  } catch (err: any) {
    console.error('Payme error:', err);
    return paymeError(id, -31008, 'Ichki server xatoligi');
  }
}

export async function GET() {
  return Response.json({
    ok: true,
    service: 'ELRIZO Payme Merchant Webhook API',
    endpoint: 'https://elrizonasiya.vercel.app/api/payment/payme',
    docs: 'https://developer.help.paycom.uz/',
    status: 'ACTIVE',
  });
}

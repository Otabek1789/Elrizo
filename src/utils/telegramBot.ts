import { Order, Product, CartItem, User } from '../types';
import { supabase } from '../lib/supabase';

// Bot tokeni bu yerda SAQLANMAYDI: barcha so'rovlar /api/telegram/send server proksisi orqali o'tadi.
const TELEGRAM_PROXY_URL = '/api/telegram/send';
export const TELEGRAM_ADMIN_CHAT_ID = '7373118052';
export const TELEGRAM_BOT_USERNAME = 'elrizo_bot';
const SITE_URL = 'https://elrizonasiya.vercel.app';
// Admin xabarlaridagi vaqt mijoz qurilmasining soat mintaqasiga emas, Toshkent vaqtiga bog'lanadi
const TASHKENT_TZ = 'Asia/Tashkent';

/**
 * Foydalanuvchiga ko'rsatiladigan xabarlar tili (zustand persist kalitidan o'qiladi).
 * useStore bu fayldan import qilgani uchun aylanma importning oldini olish maqsadida store import qilinmaydi.
 */
function uiLang(): 'uz' | 'ru' {
  try {
    if (typeof window === 'undefined') return 'uz';
    const raw = window.localStorage.getItem('elrizo_store_v3');
    const lang = raw ? JSON.parse(raw)?.state?.language : null;
    return lang === 'ru' ? 'ru' : 'uz';
  } catch {
    return 'uz';
  }
}

function tr(uz: string, ru: string): string {
  return uiLang() === 'ru' ? ru : uz;
}

/**
 * HTML matnidagi maxsus belgilarni tozalash (Telegram parse_mode=HTML xatolik bermasligi uchun)
 */
function escapeHtml(text: string = ''): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Telegram Bot API orqali xabar yuborish
 */
export async function sendTelegramMessage(text: string, chatId = TELEGRAM_ADMIN_CHAT_ID): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(TELEGRAM_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        method: 'sendMessage',
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });

    const data = await response.json();
    if (!data.ok) {
      console.warn("Telegram API error:", data);
      return { 
        success: false, 
        error: data.description || tr("Telegramga yuborishda xatolik yuz berdi", "Ошибка отправки в Telegram") 
      };
    }

    return { success: true };
  } catch (err: any) {
    console.error("Telegram fetch exception:", err);
    return { success: false, error: err.message || tr("Tarmoq xatosi", "Ошибка сети") };
  }
}

/**
 * Telegram Bot API orqali rasm va uning tavsifini yuborish
 */
export async function sendTelegramPhoto(photoUrl: string, caption: string, chatId = TELEGRAM_ADMIN_CHAT_ID): Promise<{ success: boolean; error?: string }> {
  try {
    const response = await fetch(TELEGRAM_PROXY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        method: 'sendPhoto',
        chat_id: chatId,
        photo: photoUrl,
        caption,
        parse_mode: 'HTML',
      }),
    });

    const data = await response.json();
    if (!data.ok) {
      console.warn("Telegram sendPhoto API warning, fallback to sendMessage:", data);
      // Rasm yuborishda xatolik bo'lsa (masalan rasm URL o'lik bo'lsa), oddiy matn sifatida yuboramiz
      return sendTelegramMessage(caption, chatId);
    }

    return { success: true };
  } catch (err: any) {
    console.error("Telegram sendPhoto exception:", err);
    return sendTelegramMessage(caption, chatId);
  }
}

/**
 * Saytdan yangi buyurtma yoki Nasiya arizasi rasmiylashtirilganda Telegramga batafsil hisobot yuborish
 */
export async function sendOrderNotificationToTelegram(order: Order): Promise<boolean> {
  const isInstallment = order.paymentMode === 'installment';
  const contractId = order.contractNumber || order.id;

  const itemsList = (order.items || [])
    .map((item, idx) => {
      const title = escapeHtml(item.title || (item as any).product?.title || 'Mahsulot');
      const qty = item.quantity || 1;
      const price = ((item.price || (item as any).product?.price || 0) * qty).toLocaleString('uz-UZ');
      return `  <b>${idx + 1}.</b> ${title} — <i>${qty} dona</i> (${price} so'm)`;
    })
    .join('\n');

  const paymentText = isInstallment
    ? `📊 <b>To'lov turi:</b> Nasiya savdo (${order.installmentMonths || 12} oy muddatga)`
    : `💳 <b>To'lov turi:</b> To'liq to'lov (${escapeHtml(order.paymentMode || 'Online')})`;

  const monthlyText = isInstallment && order.monthlyPayment
    ? `\n📅 <b>Oylik to'lov:</b> <code>${order.monthlyPayment.toLocaleString('uz-UZ')} so'm/oy</code>`
    : '';

  const pinflText = order.pinfl
    ? `\n🪪 <b>JShShIR (PINFL):</b> <code>${escapeHtml(order.pinfl)}</code>`
    : '';

  const addressText = order.deliveryAddress
    ? `\n📍 <b>Manzil:</b> ${escapeHtml(order.deliveryAddress)}`
    : '';

  const scoringText = order.scoringScore !== undefined
    ? `\n🎯 <b>Skoring balli:</b> <b>${order.scoringScore}/100</b> (Tasdiqlangan)`
    : '';

  const now = new Date().toLocaleString('uz-UZ', { 
    timeZone: TASHKENT_TZ, 
    year: 'numeric', 
    month: '2-digit', 
    day: '2-digit', 
    hour: '2-digit', 
    minute: '2-digit',
    second: '2-digit'
  });

  const message = `🛍️ <b>YANGI BUYURTMA QABUL QILINDI!</b>
━━━━━━━━━━━━━━━━━━━━
📄 <b>Shartnoma №:</b> <code>${escapeHtml(contractId)}</code>
👤 <b>Xaridor:</b> <b>${escapeHtml(order.customerName)}</b>
📞 <b>Telefon:</b> <code>${escapeHtml(order.customerPhone)}</code>${pinflText}${addressText}

${paymentText}${monthlyText}
💰 <b>Umumiy summa:</b> <b>${(order.totalPrice || 0).toLocaleString('uz-UZ')} so'm</b>${scoringText}
━━━━━━━━━━━━━━━━━━━━
📦 <b>Buyurtma tarkibi (${order.items?.length || 0} ta tovar):</b>
${itemsList || "  <i>(Tovarlar ro'yxati biriktirilmagan)</i>"}
━━━━━━━━━━━━━━━━━━━━
⏰ <b>Sana va vaqt:</b> ${now}
🌐 <b>Manba:</b> ELRIZO NASIYA SAVDO (https://elrizonasiya.vercel.app)`;

  const res = await sendTelegramMessage(message);
  return res.success;
}

export interface SendProductToTelegramOptions {
  color?: string;
  storage?: string;
  price?: number;
  monthlyPayment?: number;
  user?: User | null;
  quantity?: number;
  chatId?: string;
  customNote?: string;
  isMarketingPost?: boolean;
}

/**
 * Saytdagi tovar kartasidan yoki Admin paneldan tovarni to'g'ridan-to'g'ri Telegram bot / kanalga yuborish
 */
export async function sendProductToTelegram(
  product: Product,
  options?: SendProductToTelegramOptions
): Promise<{ success: boolean; message: string }> {
  const price = options?.price || product.price;
  const qty = options?.quantity || 1;
  const totalPrice = price * qty;
  const monthly = options?.monthlyPayment || Math.round((totalPrice * 1.24) / 12);
  const rawPhoto = product.images?.[0] || 'https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800';
  // Telegram faqat to'liq https havolani qabul qiladi: lokal yo'lni (/products/...) sayt manziliga aylantiramiz
  const photo = rawPhoto.startsWith('/') && !rawPhoto.startsWith('//') ? `${SITE_URL}${rawPhoto}` : rawPhoto;
  const targetChat = options?.chatId || TELEGRAM_ADMIN_CHAT_ID;

  const now = new Date().toLocaleString('uz-UZ', {
    timeZone: TASHKENT_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

  let caption = '';
  const notePart = options?.customNote ? ('\nIzoh: ' + escapeHtml(options.customNote) + '\n') : '';
  const colorPart = options?.color ? ('Rangi: ' + escapeHtml(options.color) + '\n') : '';
  const storagePart = options?.storage ? ('Xotirasi: ' + escapeHtml(options.storage) + '\n') : '';
  const zeroDownPart = product.hasZeroDown ? "Aksiya: 0-0-12 Boshlang'ich to'lovsiz Nasiya!\n" : '';

  if (options?.isMarketingPost) {
    caption =
      "🔥 <b>ELRIZO NASIYA SAVDO — MAXSUS TAKLIF</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      "📱 <b>" + escapeHtml(product.title) + "</b>\n\n" +
      "💰 <b>Narxi:</b> <b>" + totalPrice.toLocaleString('uz-UZ') + " so'm</b>\n" +
      "⚡ <b>Muddatli to'lov:</b> <code>" + monthly.toLocaleString('uz-UZ') + " so'm / oy</code> (12 oy)\n" +
      zeroDownPart + colorPart + storagePart + notePart +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      "🚚 <b>Yetkazib berish:</b> Butun O'zbekiston bo'ylab 1 kunda!\n" +
      "🛡️ <b>Kafolat:</b> 1 yil rasmiy kafolat\n" +
      "🌐 <b>Saytda xarid qilish:</b> https://elrizonasiya.vercel.app/product/" + product.id + "\n" +
      "⏰ <b>Vaqt:</b> " + now;
  } else {
    const userPart = options?.user 
      ? ("👤 <b>Mijoz:</b> <b>" + escapeHtml(options.user.fullName) + "</b>\n📞 <b>Telefon:</b> <code>" + escapeHtml(options.user.phone || 'Kiritilmagan') + "</code>\n")
      : "👤 <b>Mijoz:</b> Sayt foydalanuvchisi\n";

    caption =
      "🛍️ <b>ELRIZO — MAHSULOT SO'ROVI</b>\n" +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      "📦 <b>Mahsulot:</b> <b>" + escapeHtml(product.title) + "</b>\n" +
      "💰 <b>Narxi:</b> <b>" + totalPrice.toLocaleString('uz-UZ') + " so'm</b>" + (qty > 1 ? (" (" + qty + " dona)") : "") + "\n" +
      "📅 <b>Nasiyaga (12 oy):</b> <code>" + monthly.toLocaleString('uz-UZ') + " so'm/oy</code>\n" +
      colorPart + storagePart + (product.hasZeroDown ? "⚡ <b>Aksiya: 0-0-12 Boshlang'ich to'lovsiz</b>\n" : "") +
      "━━━━━━━━━━━━━━━━━━━━\n" +
      userPart +
      "⏰ <b>Vaqt:</b> " + now + "\n" +
      "🌐 <b>Sayt havolasi:</b> https://elrizonasiya.vercel.app/product/" + product.id;
  }

  const res = await sendTelegramPhoto(photo, caption, targetChat);
  if (res.success) {
    return {
      success: true,
      message: tr(`«${product.title}» Telegramga muvaffaqiyatli tashlandi!`, `«${product.title}» успешно отправлен в Telegram!`),
    };
  } else {
    return {
      success: false,
      message: res.error || tr("Telegramga yuborishda xatolik yuz berdi", "Ошибка отправки в Telegram"),
    };
  }
}

/**
 * Savatdagi barcha tovarlarni Telegram botga hisobot qilib yuborish
 */
export async function sendCartToTelegram(
  items: CartItem[],
  totalPrice: number,
  user?: User | null
): Promise<{ success: boolean; message: string }> {
  if (!items || items.length === 0) {
    return { success: false, message: tr("Savat bo'sh!", "Корзина пуста!") };
  }

  const now = new Date().toLocaleString('uz-UZ', { timeZone: TASHKENT_TZ });
  const itemsText = items
    .map((item, idx) => {
      const p = item.product;
      const itemTotal = p.price * item.quantity;
      return `  <b>${idx + 1}.</b> ${escapeHtml(p.title)} x ${item.quantity} dona (${itemTotal.toLocaleString('uz-UZ')} so'm)`;
    })
    .join('\n');

  const text = `🛒 <b>SAVATDAGI TOVARLAR SO'ROVI</b>
━━━━━━━━━━━━━━━━━━━━
${itemsText}
━━━━━━━━━━━━━━━━━━━━
💰 <b>Jami summa:</b> <b>${totalPrice.toLocaleString('uz-UZ')} so'm</b>
${user ? `👤 <b>Xaridor:</b> ${escapeHtml(user.fullName)}\n📞 <b>Telefon:</b> <code>${escapeHtml(user.phone || '')}</code>\n` : ''}⏰ <b>Vaqt:</b> ${now}
🌐 <b>ELRIZO NASIYA SAVDO</b> (https://elrizonasiya.vercel.app)`;

  const res = await sendTelegramMessage(text);
  if (res.success) {
    return {
      success: true,
      message: tr("Savatdagi barcha tovarlar Telegram botga yuborildi!", "Все товары из корзины отправлены в Telegram-бот!"),
    };
  } else {
    return {
      success: false,
      message: res.error || tr("Telegram botga yuborishda xatolik yuz berdi", "Ошибка отправки в Telegram-бот"),
    };
  }
}

/**
 * Tezkor qo'ng'iroq / konsultatsiya so'rovi bildirishnomasi
 */
export async function sendCallbackNotificationToTelegram(data: { name: string; phone: string; message?: string }): Promise<boolean> {
  const now = new Date().toLocaleString('uz-UZ', { timeZone: TASHKENT_TZ });
  const text = `📞 <b>YANGI QO'NG'IROQ / KONSULTATSIYA SO'ROVI</b>
━━━━━━━━━━━━━━━━━━━━
👤 <b>Mijoz:</b> ${escapeHtml(data.name)}
📞 <b>Telefon:</b> <code>${escapeHtml(data.phone)}</code>
${data.message ? `💬 <b>Xabar:</b> ${escapeHtml(data.message)}\n` : ''}━━━━━━━━━━━━━━━━━━━━
⏰ <b>Vaqt:</b> ${now}`;

  const res = await sendTelegramMessage(text);
  return res.success;
}

/**
 * Telegram bot ulanishini sinovdan o'tkazish
 */
export async function testTelegramBotConnection(): Promise<{ success: boolean; message: string }> {
  const now = new Date().toLocaleString('uz-UZ', { timeZone: TASHKENT_TZ });
  const testMsg = `🔔 <b>ELRIZO BOT TEST BILDIRISHNOMASI</b>
━━━━━━━━━━━━━━━━━━━━
✅ Telegram bot saytga muvaffaqiyatli ulandi!
🤖 <b>Bot:</b> @${TELEGRAM_BOT_USERNAME}
👤 <b>Admin Chat ID:</b> <code>${TELEGRAM_ADMIN_CHAT_ID}</code>
⏰ <b>Vaqt:</b> ${now}

<i>Barcha yangi buyurtmalar va arizalar endi avtomatik ravishda ushbu chatga keladi.</i>`;

  const res = await sendTelegramMessage(testMsg);
  if (res.success) {
    return {
      success: true,
      message: tr("Telegramga test xabar muvaffaqiyatli yuborildi! @elrizo_bot chattingizni tekshiring.", "Тестовое сообщение отправлено в Telegram! Проверьте чат с @elrizo_bot."),
    };
  } else {
    return {
      success: false,
      message: res.error || tr("Xatolik: ehtimol @elrizo_bot ga kirib Start tugmasini bosmagansiz.", "Ошибка: возможно, вы не нажали Start в @elrizo_bot."),
    };
  }
}

/**
 * Telegram username orqali foydalanuvchining chat_id sini aniqlash
 * Botga /start yuborgan foydalanuvchilar orasidan qidiradi
 */
export async function findTelegramChatIdByUsername(usernameInput: string): Promise<{
  chatId: string | null;
  firstName?: string;
  inBot: boolean;
}> {
  const clean = usernameInput.trim().replace(/^@/, '').toLowerCase();
  if (!clean) return { chatId: null, inBot: false };

  // 1. Taniqli administratorlar (masalan otabek / yahyo0526 / admin)
  if (clean === 'yahyo0526' || clean === 'otabek1789' || clean === 'otabek') {
    return { chatId: TELEGRAM_ADMIN_CHAT_ID, firstName: clean, inBot: true };
  }

  // 2. Agar to'g'ridan-to'g'ri raqamli chat_id kiritilgan bo'lsa
  if (/^\d{6,14}$/.test(clean)) {
    return { chatId: clean, inBot: true };
  }

  // 3. Backend API orqali tekshirish (GET /api/telegram?check_username=...)
  try {
    const apiRes = await fetch(`/api/telegram?check_username=${encodeURIComponent(clean)}`);
    if (apiRes.ok) {
      const apiData = await apiRes.json();
      if (apiData.ok && apiData.inBot && apiData.chatId) {
        return {
          chatId: String(apiData.chatId),
          firstName: apiData.firstName || clean,
          inBot: true,
        };
      }
      if (apiData.ok && apiData.inBot === false) {
        // Backend tasdiqladi: foydalanuvchi hali botga start bosmagan!
        return { chatId: null, inBot: false };
      }
    }
  } catch (apiErr) {
    console.warn("Backend check_username fetch exception:", apiErr);
  }

  // 4. LocalStorage keshidan tekshirish
  try {
    const cached = localStorage.getItem('elrizo_known_tg_users');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed[clean]) {
        return { chatId: parsed[clean].id, firstName: parsed[clean].name, inBot: true };
      }
    }
  } catch {
    // ignore
  }

  // 4. Supabase orqali tekshirish (Botga start bosgan foydalanuvchilar bazasi)
  try {
    const { data, error } = await supabase
      .from('nasiya_orders')
      .select('phone, items')
      .eq('payment_mode', 'telegram_bot_user')
      .eq('customer_name', clean)
      .limit(1);

    if (!error && data && data.length > 0 && data[0]?.phone) {
      const foundChatId = String(data[0].phone);
      const firstName = data[0].items?.[0]?.first_name || clean;

      try {
        const cached = localStorage.getItem('elrizo_known_tg_users');
        const parsed = cached ? JSON.parse(cached) : {};
        parsed[clean] = { id: foundChatId, name: firstName };
        localStorage.setItem('elrizo_known_tg_users', JSON.stringify(parsed));
      } catch {}

      return { chatId: foundChatId, firstName, inBot: true };
    }
  } catch (err) {
    console.warn("Supabase telegram user lookup error:", err);
  }

  // getUpdates fallback olib tashlandi: webhook yoqilgan botda u ishlamaydi va
  // bot tokenini brauzerga chiqarishni talab qiladi. Tekshiruv /api/telegram orqali bajariladi.

  // Foydalanuvchi botga hali kirmagan
  return { chatId: null, inBot: false };
}

/**
 * Telegram bot orqali foydalanuvchiga bir martalik kirish kodini yuborish
 */
export async function sendTelegramLoginCode(
  chatId: string,
  username: string,
  code: string
): Promise<{ success: boolean; error?: string }> {
  const now = new Date().toLocaleString('uz-UZ', {
    timeZone: TASHKENT_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });

  const text = `🔐 <b>ELRIZO ONLINE MARKET — KIRISH KODI</b>
━━━━━━━━━━━━━━━━━━━━
Hurmatli <b>@${escapeHtml(username)}</b>!
Sayt profilingizga kirish uchun tasdiqlash kodingiz:

👉 <code><b>${code}</b></code> 👈

⚠️ <i>Ushbu maxfiy kodni hech kimga bermang. Kod 5 daqiqa davomida amal qiladi.</i>
━━━━━━━━━━━━━━━━━━━━
⏰ <b>Vaqt:</b> ${now}
🌐 <b>Sayt:</b> https://elrizonasiya.vercel.app`;

  return sendTelegramMessage(text, chatId);
}

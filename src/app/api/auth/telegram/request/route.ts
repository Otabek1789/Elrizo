// Telegram orqali kirish: 1-bosqich — kodni SERVERDA yaratib, foydalanuvchining Telegramiga yuborish.
// Kodning o'zi brauzerga qaytarilmaydi; faqat imzolangan "challenge" qaytadi.
import { ADMIN_TG_USERNAMES, createTelegramChallenge, generateLoginCode } from '@/lib/server/session';
import { callTelegram, getAdminChatId } from '@/lib/telegramServer';
import { getSupabaseAdmin } from '@/lib/server/supabaseAdmin';
import { getClientIp, isRateLimited, tooManyRequests } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function resolveChatId(username: string): Promise<{ chatId: string; firstName?: string } | null> {
  if (ADMIN_TG_USERNAMES.includes(username)) {
    return { chatId: getAdminChatId(), firstName: username };
  }
  if (/^\d{5,14}$/.test(username)) {
    return { chatId: username };
  }
  try {
    const { data } = await getSupabaseAdmin()
      .from('nasiya_orders')
      .select('phone, items')
      .eq('contract_number', `tg_user_${username}`)
      .limit(1);
    if (data && data.length > 0 && data[0]?.phone) {
      return { chatId: String(data[0].phone), firstName: data[0].items?.[0]?.first_name };
    }
  } catch (e) {
    console.warn('Telegram foydalanuvchisini qidirishda xatolik:', e);
  }
  return null;
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (isRateLimited(`tg-code:${ip}`, 5, 10 * 60_000)) return tooManyRequests();

  let username = '';
  try {
    const body = await req.json();
    username = String(body?.username || '').trim().replace(/^@/, '').toLowerCase();
  } catch {
    return Response.json({ ok: false }, { status: 400 });
  }
  if (!username || !/^[a-z0-9_]{3,32}$/.test(username)) {
    return Response.json({ ok: false, error: 'invalid_username' }, { status: 400 });
  }

  // Bitta hisobga ko'p kod yuborilishining oldini olish
  if (isRateLimited(`tg-code-user:${username}`, 3, 10 * 60_000)) return tooManyRequests();

  const found = await resolveChatId(username);
  if (!found) {
    return Response.json({ ok: false, inBot: false });
  }

  const code = generateLoginCode();
  const now = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
  const text = `🔐 <b>ELRIZO ONLINE MARKET — KIRISH KODI</b>
━━━━━━━━━━━━━━━━━━━━
Hurmatli <b>@${escapeHtml(username)}</b>!
Sayt profilingizga kirish uchun tasdiqlash kodingiz:

👉 <code><b>${code}</b></code> 👈

⚠️ <i>Ushbu maxfiy kodni hech kimga bermang. Kod 5 daqiqa davomida amal qiladi.</i>
━━━━━━━━━━━━━━━━━━━━
⏰ <b>Vaqt:</b> ${now}
🌐 <b>Sayt:</b> https://elrizonasiya.vercel.app`;

  try {
    const res = await callTelegram('sendMessage', { chat_id: found.chatId, text, parse_mode: 'HTML' });
    if (!res?.ok) {
      return Response.json({ ok: false, inBot: false, error: 'send_failed' });
    }
  } catch (e) {
    console.error('Telegram kod yuborish xatosi:', e);
    return Response.json({ ok: false, error: 'send_failed' }, { status: 502 });
  }

  return Response.json({
    ok: true,
    inBot: true,
    firstName: found.firstName || username,
    challenge: createTelegramChallenge(found.chatId, username, code),
  });
}

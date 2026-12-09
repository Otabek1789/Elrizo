// Brauzerdan Telegramga xabar yuborish uchun server proksi.
// Bot tokeni faqat serverda qoladi, brauzerga chiqmaydi.
import { callTelegram, getAdminChatId } from '@/lib/telegramServer';
import { getSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const MAX_TEXT = 4096;
const MAX_CAPTION = 1024;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

// Oddiy IP bo'yicha cheklov (spamdan himoya). Serverless'da har bir instansiya uchun alohida.
const hits = new Map<string, { count: number; reset: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  // Xotira cheksiz o'smasligi uchun muddati o'tgan yozuvlarni tozalash
  if (hits.size > 5000) {
    hits.forEach((v, k) => {
      if (v.reset < now) hits.delete(k);
    });
  }
  const entry = hits.get(ip);
  if (!entry || entry.reset < now) {
    hits.set(ip, { count: 1, reset: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
  if (rateLimited(ip)) {
    return Response.json({ ok: false, description: 'Juda ko\'p so\'rov. Birozdan so\'ng urinib ko\'ring.' }, { status: 429 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, description: 'Noto\'g\'ri so\'rov' }, { status: 400 });
  }

  const method = body?.method;
  const chatId = String(body?.chat_id || getAdminChatId());
  if (!/^-?\d{5,20}$/.test(chatId) && !/^@[A-Za-z0-9_]{5,32}$/.test(chatId)) {
    return Response.json({ ok: false, description: 'Noto\'g\'ri chat_id' }, { status: 400 });
  }
  // Admin chatidan boshqa chat/kanalga faqat administrator yubora oladi
  if (chatId !== getAdminChatId() && getSession(req)?.role !== 'admin') {
    return Response.json({ ok: false, description: 'Ruxsat yo\'q' }, { status: 403 });
  }

  try {
    if (method === 'sendMessage') {
      const text = String(body?.text || '').slice(0, MAX_TEXT);
      if (!text) return Response.json({ ok: false, description: 'Matn bo\'sh' }, { status: 400 });
      const data = await callTelegram('sendMessage', {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
      return Response.json(data);
    }

    if (method === 'sendPhoto') {
      const photo = String(body?.photo || '');
      if (!/^https:\/\//.test(photo)) {
        return Response.json({ ok: false, description: 'Rasm havolasi noto\'g\'ri' }, { status: 400 });
      }
      const data = await callTelegram('sendPhoto', {
        chat_id: chatId,
        photo,
        caption: String(body?.caption || '').slice(0, MAX_CAPTION),
        parse_mode: 'HTML',
      });
      return Response.json(data);
    }

    return Response.json({ ok: false, description: 'Qo\'llab-quvvatlanmaydigan metod' }, { status: 400 });
  } catch (err) {
    console.error('Telegram proxy error:', err);
    return Response.json({ ok: false, description: 'Telegram serveriga ulanishda xatolik' }, { status: 502 });
  }
}

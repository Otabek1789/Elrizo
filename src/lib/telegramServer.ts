// FAQAT SERVERDA ishlatiladi (API route'lar). Brauzer kodidan import qilmang!
// Bot tokeni hech qachon NEXT_PUBLIC_ o'zgaruvchida yoki kodda saqlanmasligi kerak.

export function getBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error('TELEGRAM_BOT_TOKEN muhit o\'zgaruvchisi sozlanmagan');
  }
  return token;
}

export function getAdminChatId(): string {
  return process.env.TELEGRAM_ADMIN_CHAT_ID || '7373118052';
}

export async function callTelegram(method: string, payload?: Record<string, unknown>): Promise<any> {
  const res = await fetch(`https://api.telegram.org/bot${getBotToken()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
  });
  return res.json();
}

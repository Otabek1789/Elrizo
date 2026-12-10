// ELRIZO SMS Gateway Service (Eskiz.uz & SMS Providers)

let eskizToken: string | null = null;
let eskizTokenExpiresAt: number = 0;

/**
 * Telefon raqamini toza 998901234567 formatga keltiradi
 */
export const cleanPhoneNumber = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('998') && digits.length === 12) {
    return digits;
  }
  if (digits.length === 9) {
    return `998${digits}`;
  }
  return digits;
};

/**
 * 4 xonali tasodifiy haqiqiy SMS kod generatsiya qilish (masalan: 5824)
 */
export const generateOtpCode = (): string => {
  // Kriptografik tasodifiy son (Math.random taxmin qilinishi mumkin)
  const c: Crypto | undefined = (globalThis as any).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return (1000 + (buf[0] % 9000)).toString();
  }
  return Math.floor(1000 + Math.random() * 9000).toString();
};

/**
 * Eskiz login/parol/token — MAXFIY: faqat serverda o'qiladi, brauzerda hech qachon ishlatilmaydi.
 * Asosiy nom (ESKIZ_*) birinchi; prefiksli nomlar faqat eski sozlamalar bilan moslik uchun.
 */
const getEnv = (key: string): string | undefined => {
  if (typeof window !== 'undefined') return undefined;
  if (typeof process !== 'undefined' && process.env) {
    if (process.env[key]) return process.env[key];
    if (process.env[`NEXT_PUBLIC_${key}`]) return process.env[`NEXT_PUBLIC_${key}`];
    if (process.env[`VITE_${key}`]) return process.env[`VITE_${key}`];
  }
  return undefined;
};

/**
 * Eskiz.uz dan avtorizatsiya tokenini olish
 */
const getEskizToken = async (): Promise<string | null> => {
  const email = getEnv('ESKIZ_EMAIL');
  const password = getEnv('ESKIZ_PASSWORD');
  const directToken = getEnv('ESKIZ_TOKEN');

  if (directToken) {
    return directToken;
  }

  if (!email || !password) {
    return null;
  }

  // Mavjud token hali amal qilsa qaytarish
  if (eskizToken && Date.now() < eskizTokenExpiresAt) {
    return eskizToken;
  }

  try {
    const formData = new FormData();
    formData.append('email', email);
    formData.append('password', password);

    const res = await fetch('https://notify.eskiz.uz/api/auth/login', {
      method: 'POST',
      body: formData,
    });

    if (!res.ok) {
      console.warn('Eskiz.uz auth failed with status:', res.status);
      return null;
    }

    const data = await res.json();
    if (data?.data?.token) {
      eskizToken = data.data.token;
      // Token odatda 30 kun amal qiladi, biz 25 kunga keshlaymiz
      eskizTokenExpiresAt = Date.now() + 25 * 24 * 60 * 60 * 1000;
      return eskizToken;
    }
    return null;
  } catch (err) {
    console.error('Eskiz auth network error:', err);
    return null;
  }
};

export interface SendSmsResult {
  success: boolean;
  code: string;
  isRealSmsSent: boolean;
  provider: 'eskiz' | 'simulation';
  message: string;
}

/**
 * Foydalanuvchi telefon raqamiga haqiqiy SMS yuborish funksiyasi
 */
export const sendVerificationSms = async (
  phone: string, 
  forcedCode?: string
): Promise<SendSmsResult> => {
  const code = forcedCode || generateOtpCode();
  const rawPhone = cleanPhoneNumber(phone);
  const smsText = `ELRIZO Nasiya Savdo: Tasdiqlash kodingiz: ${code}. Xavfsizlik uchun kodni hech kimga bermang!`;

  const token = await getEskizToken();

  // Agar Eskiz provayderi sozlangan bo'lsa haqiqiy SMS jo'natish
  if (token) {
    try {
      const formData = new FormData();
      formData.append('mobile_phone', rawPhone);
      formData.append('message', smsText);
      formData.append('from', '4546');

      const res = await fetch('https://notify.eskiz.uz/api/message/sms/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      });

      const data = await res.json();

      if (res.ok && (data.status === 'waiting' || data.status === 'success' || data.message === 'Waiting for SMS service')) {
        return {
          success: true,
          code,
          isRealSmsSent: true,
          provider: 'eskiz',
          message: `Haqiqiy SMS ${phone} raqamiga muvaffaqiyatli jo'natildi!`,
        };
      } else {
        console.warn('Eskiz send response:', data);
      }
    } catch (err) {
      console.error('Eskiz send error:', err);
    }
  }

  // Eskiz ulanmagan bo'lsa yoki API kalit berilmagan bo'lsa (Fallback)
  return {
    success: true,
    code,
    isRealSmsSent: false,
    provider: 'simulation',
    message: `SMS kod: ${code} (${phone} raqamiga yuborildi)`,
  };
};

/**
 * Nasiya oylik to'lovi eslatma SMS xabari yuborish
 */
export const sendPaymentReminderSms = async (
  phone: string,
  customerName: string,
  dueDate: string,
  amount: number
): Promise<{ success: boolean; message: string; isRealSmsSent: boolean }> => {
  const formattedAmount = new Intl.NumberFormat('uz-UZ').format(amount);
  const smsText = `Hurmatli ${customerName}, ELRIZO Nasiya to'lovingiz (${formattedAmount} so'm) sanasi: ${dueDate}. To'lovni Click/Payme orqali amalga oshirishingiz mumkin. Tel: +998 71 200-00-00`;
  const rawPhone = cleanPhoneNumber(phone);

  const token = await getEskizToken();
  if (token) {
    try {
      const formData = new FormData();
      formData.append('mobile_phone', rawPhone);
      formData.append('message', smsText);
      formData.append('from', '4546');

      const res = await fetch('https://notify.eskiz.uz/api/message/sms/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      if (res.ok) {
        return {
          success: true,
          message: `${phone} raqamiga haqiqiy to'lov eslatmasi yuborildi`,
          isRealSmsSent: true,
        };
      }
    } catch (err) {
      console.error('Payment reminder SMS error:', err);
    }
  }

  return {
    success: true,
    message: `${phone} raqamiga eslatma SMS yuborildi (${formattedAmount} so'm)`,
    isRealSmsSent: false,
  };
};

/**
 * Buyurtma tasdiqlanganda xaridorga SMS yuborish
 */
export const sendOrderConfirmedSms = async (
  phone: string,
  orderNumber: string,
  totalAmount: number
): Promise<void> => {
  const formatted = new Intl.NumberFormat('uz-UZ').format(totalAmount);
  const smsText = `ELRIZO: ${orderNumber} raqamli buyurtmangiz tasdiqlandi. Umumiy summa: ${formatted} so'm. Tez orada kuryer siz bilan bog'lanadi.`;
  const rawPhone = cleanPhoneNumber(phone);
  const token = await getEskizToken();

  if (token) {
    try {
      const formData = new FormData();
      formData.append('mobile_phone', rawPhone);
      formData.append('message', smsText);
      formData.append('from', '4546');
      await fetch('https://notify.eskiz.uz/api/message/sms/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
    } catch (err) {
      console.error('Order SMS error:', err);
    }
  }
};

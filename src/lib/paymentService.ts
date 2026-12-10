/**
 * Uzbekistan Payment Gateway Service (Payme, Click, Uzum Pay)
 * Provides official URL generation for checkout and real payment processing.
 */

export interface PaymentInvoiceParams {
  orderId: string;
  contractNumber: string;
  amount: number; // in UZS (so'm)
  customerPhone?: string;
  description?: string;
  returnUrl?: string;
}

export interface PaymentGatewayResult {
  provider: 'payme' | 'click' | 'uzumpay';
  paymentUrl: string;
  isTestMode: boolean;
}

export interface PaymentMerchantConfig {
  paymeMerchantId: string;
  paymeKey?: string;
  clickServiceId: string;
  clickMerchantId: string;
  clickSecretKey?: string;
  isLive: boolean;
}

const STORAGE_KEY = 'elrizo_payment_merchant_config';

// Ommaviy (maxfiy bo'lmagan) merchant identifikatorlari.
// Next.js brauzer bundle'iga faqat LITERAL `process.env.NEXT_PUBLIC_*` murojaatlarini joylaydi —
// dinamik `process.env[key]` brauzerda doim bo'sh bo'lib, mijozlar demo merchant'ga yo'naltirilardi.
const PUBLIC_ENV: Record<string, string | undefined> = {
  PAYME_MERCHANT_ID: process.env.NEXT_PUBLIC_PAYME_MERCHANT_ID,
  CLICK_SERVICE_ID: process.env.NEXT_PUBLIC_CLICK_SERVICE_ID,
  CLICK_MERCHANT_ID: process.env.NEXT_PUBLIC_CLICK_MERCHANT_ID,
};

const getEnv = (key: 'PAYME_MERCHANT_ID' | 'CLICK_SERVICE_ID' | 'CLICK_MERCHANT_ID', fallback: string): string => {
  if (PUBLIC_ENV[key]) return PUBLIC_ENV[key] as string;
  if (typeof process !== 'undefined' && process.env) {
    if (process.env[key]) return process.env[key] as string;
    if (process.env[`VITE_${key}`]) return process.env[`VITE_${key}`] as string;
  }
  return fallback;
};

// Retrieve configured merchant details from localStorage or environment variables.
// MUHIM: maxfiy kalitlar (PAYME_KEY, CLICK_SECRET_KEY) faqat serverdagi webhook'larda kerak.
// Ular brauzerda o'qilmaydi va localStorage'ga yozilmaydi (XSS orqali o'g'irlanmasligi uchun).
export const getPaymentMerchantConfig = (): PaymentMerchantConfig => {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          // Eski versiyalar saqlab qo'ygan maxfiy kalitlarni tozalash
          if (parsed.paymeKey || parsed.clickSecretKey) {
            const { paymeKey: _pk, clickSecretKey: _ck, ...safe } = parsed;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(safe));
          }
          return {
            paymeMerchantId: parsed.paymeMerchantId || getEnv('PAYME_MERCHANT_ID', ''),
            paymeKey: '',
            clickServiceId: parsed.clickServiceId || getEnv('CLICK_SERVICE_ID', ''),
            clickMerchantId: parsed.clickMerchantId || getEnv('CLICK_MERCHANT_ID', ''),
            clickSecretKey: '',
            isLive: Boolean(parsed.paymeMerchantId || getEnv('PAYME_MERCHANT_ID', '')),
          };
        }
      }
    } catch {}
  }

  const paymeMerchantId = getEnv('PAYME_MERCHANT_ID', '');
  const clickServiceId = getEnv('CLICK_SERVICE_ID', '');
  const clickMerchantId = getEnv('CLICK_MERCHANT_ID', '');

  return {
    paymeMerchantId,
    paymeKey: '',
    clickServiceId,
    clickMerchantId,
    clickSecretKey: '',
    isLive: Boolean(paymeMerchantId || clickServiceId),
  };
};

export const savePaymentMerchantConfig = (config: Partial<PaymentMerchantConfig>): void => {
  if (typeof window !== 'undefined') {
    try {
      const current = getPaymentMerchantConfig();
      const { paymeKey: _pk, clickSecretKey: _ck, ...rest } = { ...current, ...config };
      const updated = rest;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (err) {
      console.warn('Failed to save payment merchant config:', err);
    }
  }
};

/**
 * Payme rasmiy to'lov havolasini shakllantirish
 * Format: https://checkout.paycom.uz/{base64(m=...;ac.order_id=...;a=...;c=...)}
 */
export const createPaymeInvoiceUrl = (params: PaymentInvoiceParams): string => {
  const config = getPaymentMerchantConfig();
  // Zaxira (demo) ID ishlatilmaydi: aks holda pul begona merchantga o'tib ketishi mumkin.
  const merchantId = config.paymeMerchantId;
  if (!merchantId) console.error('[payme] NEXT_PUBLIC_PAYME_MERCHANT_ID sozlanmagan');

  // Payme expects amount in Tiyin (1 UZS = 100 Tiyin)
  const amountInTiyin = Math.round(params.amount * 100);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://elrizonasiya.vercel.app';
  const returnUrl = params.returnUrl || `${origin}/checkout?payment=success&orderId=${params.contractNumber}`;

  const rawParams = `m=${merchantId};ac.order_id=${params.contractNumber};a=${amountInTiyin};c=${returnUrl}`;

  // Safe Base64 encoding for browser & server
  const encoded = typeof btoa !== 'undefined'
    ? btoa(unescape(encodeURIComponent(rawParams)))
    : Buffer.from(rawParams).toString('base64');

  return `https://checkout.paycom.uz/${encoded}`;
};

/**
 * Click rasmiy to'lov havolasini shakllantirish
 * Format: https://my.click.uz/services/pay?service_id=...&merchant_id=...&amount=...&transaction_param=...&return_url=...
 */
export const createClickInvoiceUrl = (params: PaymentInvoiceParams): string => {
  const config = getPaymentMerchantConfig();
  // Zaxira (demo) ID ishlatilmaydi: aks holda pul begona merchantga o'tib ketishi mumkin.
  const serviceId = config.clickServiceId;
  const merchantId = config.clickMerchantId;
  if (!serviceId || !merchantId) console.error('[click] NEXT_PUBLIC_CLICK_SERVICE_ID / NEXT_PUBLIC_CLICK_MERCHANT_ID sozlanmagan');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://elrizonasiya.vercel.app';
  const returnUrl = encodeURIComponent(params.returnUrl || `${origin}/checkout?payment=success&orderId=${params.contractNumber}`);

  return `https://my.click.uz/services/pay?service_id=${serviceId}&merchant_id=${merchantId}&amount=${params.amount}&transaction_param=${encodeURIComponent(params.contractNumber)}&return_url=${returnUrl}`;
};

/**
 * Uzum Pay rasmiy to'lov havolasi
 */
export const createUzumPayInvoiceUrl = (params: PaymentInvoiceParams): string => {
  return `https://uzumpay.uz/pay?order_id=${encodeURIComponent(params.contractNumber)}&amount=${params.amount}`;
};

/**
 * To'lov tizimi haqiqatan ulanganmi (merchant ID sozlanganmi).
 * Sozlanmagan bo'lsa mijozni to'lov sahifasiga yubormaslik kerak: havola ishlamaydi.
 * Uzum Pay uchun serverda to'lovni tasdiqlovchi webhook yo'q, shuning uchun u hozircha o'chiq.
 * Eslatma: localStorage'ni o'qiydi — komponentlarda useEffect ichida chaqiring (SSR mos kelmasligi uchun).
 */
export const isPaymentProviderConfigured = (provider: 'payme' | 'click' | 'uzumpay'): boolean => {
  const config = getPaymentMerchantConfig();
  if (provider === 'payme') return Boolean(config.paymeMerchantId);
  if (provider === 'click') return Boolean(config.clickServiceId && config.clickMerchantId);
  return false;
};

export const generatePaymentLink = (
  provider: 'payme' | 'click' | 'uzumpay',
  params: PaymentInvoiceParams
): PaymentGatewayResult => {
  const config = getPaymentMerchantConfig();
  let url = '';
  switch (provider) {
    case 'payme':
      url = createPaymeInvoiceUrl(params);
      break;
    case 'click':
      url = createClickInvoiceUrl(params);
      break;
    case 'uzumpay':
      url = createUzumPayInvoiceUrl(params);
      break;
  }

  const isTestMode = provider === 'payme'
    ? !Boolean(config.paymeMerchantId)
    : provider === 'click'
    ? !Boolean(config.clickServiceId)
    : true;

  return {
    provider,
    paymentUrl: url,
    isTestMode,
  };
};

/**
 * Har qanday platformada (Telegram Mini App, Mobile, Desktop brauzer)
 * to'lov sahifasini to'g'ri va xavfsiz ochish
 */
export const openPaymentCheckout = (paymentUrl: string): void => {
  if (typeof window === 'undefined') return;

  // 1. Agar Telegram Mini App ichida ochilgan bo'lsa:
  const tg = (window as any).Telegram?.WebApp;
  if (tg && typeof tg.openLink === 'function') {
    tg.openLink(paymentUrl);
    return;
  }

  // 2. Oddiy brauzerda:
  // window.open popuplari mobil brauzerlar tomonidan bloklanishi mumkinligi sababli,
  // to'g'ridan-to'g'ri o'sha oynada to'lov shlyuziga yo'naltirish eng ishonchli usuldir
  window.location.href = paymentUrl;
};

// FAQAT SERVERDA ishlatiladi.
// Buyurtma summasini brauzer yuborgan raqamlarga ishonmasdan qayta hisoblash.
//
// Narx manbai: Supabase'dagi `products` jadvali (mavjud bo'lsa), aks holda koddagi katalog (mockData).
// Hisob-kitob qoidalari brauzerdagi Checkout bilan bir xil:
//   subtotal  = Σ narx × miqdor
//   chegirma  = promokod (foiz yoki qat'iy summa, minimal buyurtma va muddat tekshiriladi)
//   keshbek   = ko'pi bilan subtotal'ning 30% i
//   jami      = subtotal − chegirma − keshbek
//   oylik     = Σ calculateMonthlyPaymentQuick(narx, muddat, 0-0-12) × miqdor × (jami / subtotal)
import { PRODUCTS } from '@/data/mockData';
import { INITIAL_PROMO_CODES } from '@/data/promoCodes';
import { calculateMonthlyPaymentQuick } from '@/utils/calculator';
import { getStorageOptions } from '@/utils/productVariants';
import { getSupabaseAdmin } from './supabaseAdmin';
import type { PromoCode } from '@/types';

export const CASHBACK_MAX_SHARE = 0.3;
const ALLOWED_MONTHS = [3, 6, 12, 24] as const;
type Months = (typeof ALLOWED_MONTHS)[number];

interface CatalogEntry {
  /** Ruxsat etilgan narxlar: asosiy narx va xotira (storage) variantlari narxlari */
  prices: number[];
  hasZeroDown: boolean;
  inStock: boolean;
}

export interface PricedItem {
  productId: string;
  title: string;
  price: number;
  quantity: number;
  monthlyPayment?: number;
}

export interface PricingResult {
  items: PricedItem[];
  subtotal: number;
  discountAmount: number;
  promoCode: string | null;
  /** Promokod nima uchun qo'llanmadi (mijozga tushuntirish uchun) */
  promoRejected: 'invalid_promo' | 'promo_already_used' | 'promo_min_order' | null;
  cashbackSpent: number;
  total: number;
  monthlyPayment: number;
  installmentMonths: Months | null;
}

export type PricingError =
  | { error: 'invalid_items' }
  | { error: 'unknown_product'; productId: string }
  | { error: 'price_mismatch'; productId: string; expected: number[] }
  | { error: 'out_of_stock'; productId: string }
;

/**
 * Promokod muddati tugaganmi. Faqat sana ("2026-12-31") berilgan bo'lsa — o'sha kun Toshkent vaqti bilan
 * oxirigacha amal qiladi (aks holda UTC yarim tunda, ya'ni Toshkentda soat 05:00 da tugab qolardi).
 */
export function isPromoExpired(expiresAt: string | undefined | null, now = Date.now()): boolean {
  if (!expiresAt) return false;
  const raw = String(expiresAt).trim();
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? Date.parse(`${raw}T23:59:59.999+05:00`) : Date.parse(raw);
  return Number.isFinite(ts) ? ts < now : false;
}

const toNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function variantPrices(base: number, storage: unknown): number[] {
  const prices = new Set<number>([Math.round(base)]);
  if (Array.isArray(storage)) {
    for (const opt of storage) {
      const offset = toNum((opt as any)?.priceOffset ?? (opt as any)?.price_offset);
      if (offset) prices.add(Math.round(base + offset));
    }
  }
  return Array.from(prices);
}

/** Buyurtmadagi mahsulotlar uchun katalog narxlari. Bazadagi qator koddagi katalogdan ustun turadi. */
async function loadCatalog(ids: string[]): Promise<Map<string, CatalogEntry>> {
  const catalog = new Map<string, CatalogEntry>();
  for (const p of PRODUCTS) {
    if (!ids.includes(p.id)) continue;
    catalog.set(p.id, {
      prices: variantPrices(p.price, getStorageOptions(p)),
      hasZeroDown: p.hasZeroDown !== false,
      inStock: p.inStock !== false,
    });
  }

  try {
    const { data, error } = await getSupabaseAdmin()
      .from('products')
      .select('id, title, category_id, colors, price, storage_options, has_zero_down, in_stock')
      .in('id', ids);
    if (!error && data) {
      for (const row of data as any[]) {
        catalog.set(String(row.id), {
          prices: variantPrices(
            toNum(row.price),
            getStorageOptions({
              title: row.title,
              categoryId: row.category_id,
              colors: Array.isArray(row.colors) ? row.colors : undefined,
              storageOptions: Array.isArray(row.storage_options) ? row.storage_options : undefined,
            })
          ),
          hasZeroDown: row.has_zero_down !== false,
          inStock: row.in_stock !== false,
        });
      }
    }
    // Jadval yo'q (PGRST205) yoki boshqa xato — koddagi katalog bilan davom etamiz
  } catch (e) {
    console.warn("products jadvalini o'qib bo'lmadi, koddagi katalog ishlatiladi:", e);
  }
  return catalog;
}

/** Promokod: avval bazadagi promo_codes (admin qo'shganlari ham), jadval bo'lmasa — koddagi ro'yxat */
async function findPromo(code: string): Promise<PromoCode | null> {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('promo_codes')
      .select('id, code, discount_type, discount_value, description, min_order_amount, expires_at, is_active')
      .eq('code', code)
      .limit(1)
      .maybeSingle();
    if (!error) {
      if (!data) return null;
      return {
        id: String(data.id),
        code: String(data.code),
        discountType: data.discount_type === 'fixed' ? 'fixed' : 'percentage',
        discountValue: toNum(data.discount_value),
        description: String(data.description ?? ''),
        minOrderAmount: toNum(data.min_order_amount),
        expiresAt: data.expires_at ?? undefined,
        isActive: data.is_active !== false,
      };
    }
  } catch (e) {
    console.warn("promo_codes jadvalini o'qib bo'lmadi:", e);
  }
  return INITIAL_PROMO_CODES.find((p) => p.code.toUpperCase() === code) || null;
}

function normalizeMonths(v: unknown): Months | null {
  const n = Math.floor(toNum(v));
  return (ALLOWED_MONTHS as readonly number[]).includes(n) ? (n as Months) : null;
}

// Telefonni solishtirish uchun oxirgi 9 raqam: "+998 90 123 45 67", "998901234567" va "901234567" bir xil
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '').slice(-9);

/** Shu telefon raqami bu promokodni avval ishlatganmi (bekor qilingan buyurtmalar hisobga olinmaydi) */
async function promoUsedByPhone(code: string, phone: string): Promise<boolean> {
  const phoneDigits = digits(phone);
  if (phoneDigits.length < 9) return false;
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('nasiya_orders')
      .select('phone, status')
      .eq('promo_code', code)
      .neq('status', 'cancelled')
      .limit(500);
    if (error || !data) return false;
    return data.some((r: any) => digits(r.phone) === phoneDigits);
  } catch {
    return false;
  }
}

export async function priceOrder(body: any): Promise<PricingResult | PricingError> {
  const rawItems: any[] = Array.isArray(body?.items) ? body.items.slice(0, 50) : [];
  if (rawItems.length === 0) return { error: 'invalid_items' };

  if (rawItems.some((i) => !i?.productId)) return { error: 'invalid_items' };
  const ids = Array.from(new Set(rawItems.map((i) => String(i.productId))));
  const catalog = await loadCatalog(ids);

  const months = normalizeMonths(body?.installmentMonths);
  const isInstallment = body?.paymentMode === 'installment' && months !== null;

  const items: PricedItem[] = [];
  let subtotal = 0;
  let monthlyRaw = 0;

  for (const raw of rawItems) {
    const productId = String(raw.productId);
    const entry = catalog.get(productId);
    if (!entry) return { error: 'unknown_product', productId };
    if (!entry.inStock) return { error: 'out_of_stock', productId };

    const quantity = Math.max(1, Math.min(100, Math.floor(toNum(raw.quantity) || 1)));
    // Brauzer tanlangan variant narxini yuboradi — u ruxsat etilganlardan biri bo'lishi kerak
    const claimed = Math.round(toNum(raw.price));
    if (!entry.prices.includes(claimed)) {
      return { error: 'price_mismatch', productId, expected: entry.prices };
    }

    const item: PricedItem = {
      productId,
      title: String(raw.title ?? '').slice(0, 200),
      price: claimed,
      quantity,
    };
    if (isInstallment) {
      item.monthlyPayment = calculateMonthlyPaymentQuick(claimed, months!, entry.hasZeroDown);
      monthlyRaw += item.monthlyPayment * quantity;
    }
    items.push(item);
    subtotal += claimed * quantity;
  }

  // Promokod
  let discountAmount = 0;
  let promoCode: string | null = null;
  let promoRejected: PricingResult['promoRejected'] = null;
  const rawPromo = String(body?.promoCode ?? '').trim().toUpperCase();
  if (rawPromo) {
    const promo = /^[A-Z0-9_-]{2,40}$/.test(rawPromo) ? await findPromo(rawPromo) : null;
    const expired = isPromoExpired(promo?.expiresAt);
    // Yaroqsiz promokod buyurtmani to'xtatmaydi — faqat chegirma berilmaydi
    if (!promo || !promo.isActive || expired) {
      promoRejected = 'invalid_promo';
    } else if (promo.minOrderAmount && subtotal < promo.minOrderAmount) {
      promoRejected = 'promo_min_order';
    } else if (await promoUsedByPhone(promo.code, body?.phone)) {
      promoRejected = 'promo_already_used';
    } else {
      discountAmount =
        promo.discountType === 'percentage'
          ? Math.round(subtotal * (Math.min(100, promo.discountValue) / 100))
          : Math.min(promo.discountValue, subtotal);
      promoCode = promo.code;
    }
  }

  // Keshbek: balansni serverda tekshirib bo'lmaydi (profil jadvali yo'q), shuning uchun kamida qoidadagi chegara
  const cashbackSpent = Math.min(
    Math.max(0, Math.round(toNum(body?.cashbackSpent))),
    Math.floor(subtotal * CASHBACK_MAX_SHARE)
  );

  const total = Math.max(0, subtotal - discountAmount - cashbackSpent);
  const monthlyPayment = isInstallment && subtotal > 0 ? Math.round(monthlyRaw * (total / subtotal)) : 0;

  return {
    items,
    subtotal,
    discountAmount,
    promoCode,
    promoRejected,
    cashbackSpent,
    total,
    monthlyPayment,
    installmentMonths: isInstallment ? months : null,
  };
}

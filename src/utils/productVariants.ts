import { DEFAULT_STORAGE_OPTIONS } from '../data/mockReviews';

type VariantSource = {
  title?: string;
  categoryId?: string;
  colors?: unknown[];
  storageOptions?: { size: string; priceOffset?: number }[];
};

const NON_PHONE_WORDS = ['watch', 'soat', 'airpods', 'quloqchin', 'naushnik', 'playstation', 'ps5'];

/** Rang va xotira variantlari tanlanadigan "telefon" tovarimi. Mahsulot sahifasi ham, server ham shu qoidadan foydalanadi. */
export function isPhoneProduct(product: VariantSource): boolean {
  if (product.colors && product.colors.length > 0) return true;
  if (product.categoryId === 'cat-smartphones') {
    const titleLower = (product.title || '').toLowerCase();
    // Soat, naushnik, konsollarni chiqarib tashlaymiz
    return !NON_PHONE_WORDS.some((w) => titleLower.includes(w));
  }
  return false;
}

/** Tanlash mumkin bo'lgan xotira variantlari (narx qo'shimchasi bilan) */
export function getStorageOptions(product: VariantSource): { size: string; priceOffset?: number }[] {
  if (!isPhoneProduct(product)) return [];
  if (product.storageOptions && product.storageOptions.length > 0) return product.storageOptions;
  return DEFAULT_STORAGE_OPTIONS;
}

import { PromoCode } from '../types';

// Mijozlar qo'llay oladigan promokodlar. Server (/api/orders) ham chegirmani shu ro'yxat bo'yicha
// qayta hisoblaydi, shuning uchun ro'yxatni faqat shu yerda o'zgartiring.
export const INITIAL_PROMO_CODES: PromoCode[] = [
  {
    id: 'promo-welcome10',
    code: 'WELCOME10',
    discountType: 'percentage',
    discountValue: 10,
    description: "Yangi mijozlar uchun 10% chegirma",
    isActive: true,
    usageCount: 0,
  },
  {
    id: 'promo-elrizo15',
    code: 'ELRIZO15',
    discountType: 'percentage',
    discountValue: 15,
    description: "ELRIZO maxsus aksiyasi — 15% chegirma",
    isActive: true,
    usageCount: 0,
  },
  {
    id: 'promo-super500',
    code: 'SUPER500',
    discountType: 'fixed',
    discountValue: 500000,
    minOrderAmount: 3000000,
    description: "3 000 000 so'mdan yuqori xaridga 500 000 so'm sovg'a",
    isActive: true,
    usageCount: 0,
  },
  {
    id: 'promo-bahor20',
    code: 'BAHOR20',
    discountType: 'percentage',
    discountValue: 20,
    description: "Bahoriy katta chegirma 20%",
    isActive: true,
    usageCount: 0,
  },
];

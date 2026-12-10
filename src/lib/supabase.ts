import { createClient } from '@supabase/supabase-js';
import { Product, User, Review, CashbackTransaction, Order, PromoCode, Category } from '../types';

const getEnvVar = (key: string, fallback: string): string => {
  if (typeof process !== 'undefined' && process.env) {
    if (process.env[`NEXT_PUBLIC_${key}`]) return process.env[`NEXT_PUBLIC_${key}`] as string;
    if (process.env[key]) return process.env[key] as string;
    if (process.env[`VITE_${key}`]) return process.env[`VITE_${key}`] as string;
  }
  try {
    if (typeof (import.meta as any) !== 'undefined' && (import.meta as any).env) {
      if ((import.meta as any).env[`VITE_${key}`]) return (import.meta as any).env[`VITE_${key}`];
      if ((import.meta as any).env[key]) return (import.meta as any).env[key];
    }
  } catch (e) {}
  return fallback;
};

// Next.js brauzer bundle'iga faqat LITERAL `process.env.NEXT_PUBLIC_*` murojaatlarini joylaydi;
// getEnvVar ichidagi dinamik `process.env[...]` brauzerda doim bo'sh, shuning uchun avval literal o'qiymiz.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || getEnvVar('SUPABASE_URL', 'https://bdpmekcxbfeydodkyrbn.supabase.co');
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || getEnvVar(
  'SUPABASE_ANON_KEY',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJkcG1la2N4YmZleWRvZGt5cmJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNjI1NzcsImV4cCI6MjEwNzYzODU3N30.Ykj64EUX08JYpb0YMQFtjeVhtiyJU3pEnxqkA4tOt9E'
);

export const ADMIN_EMAIL = 'otabek1789@gmail.com';

/**
 * Administrator parolini serverda tekshirish (parol brauzer kodida saqlanmaydi).
 * Parol Vercel'dagi ADMIN_PASSWORD muhit o'zgaruvchisida turadi.
 */
export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!password) return false;
  try {
    const res = await fetch('/api/auth/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data?.ok === true;
  } catch {
    return false;
  }
}

export const isAdminUser = (email?: string): boolean => {
  return email?.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    autoRefreshToken: true,
  },
});

/**
 * Supabase orqali Email va Parol bilan kirish (yoki ro'yxatdan o'tkazish)
 */
export async function authenticateWithSupabase(email: string, password: string, lang: 'uz' | 'ru' = 'uz'): Promise<{
  success: boolean;
  user?: any;
  isAdmin: boolean;
  error?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  const ru = lang === 'ru';
  const MSG = {
    adminWrong: ru ? 'Неверный пароль администратора' : "Administrator paroli noto'g'ri",
    serverSession: ru ? 'Не удалось открыть сессию на сервере. Попробуйте снова.' : "Server sessiyasini ochib bo'lmadi. Qayta urinib ko'ring.",
    notConfirmed: ru
      ? 'Неверный пароль или email ещё не подтверждён. Перейдите по ссылке из письма.'
      : "Parol noto'g'ri yoki email hali tasdiqlanmagan. Pochtangizdagi tasdiqlash havolasini bosing.",
    wrongCreds: ru ? 'Неверный email или пароль' : "Email yoki parol noto'g'ri",
    weakPassword: ru ? 'Пароль должен содержать не менее 6 символов' : "Parol kamida 6 ta belgidan iborat bo'lishi kerak",
    invalidEmail: ru ? 'Некорректный email' : "Email manzili noto'g'ri",
    rateLimit: ru ? 'Слишком много попыток. Попробуйте позже.' : "Juda ko'p urinish. Birozdan so'ng qayta urinib ko'ring.",
    generic: ru ? 'Ошибка при входе в систему' : 'Tizimga kirishda xatolik yuz berdi',
  };
  // Supabase xabarlari inglizcha keladi — foydalanuvchiga tanlangan tilda ko'rsatamiz
  const localize = (raw?: string): string => {
    const m = (raw || '').toLowerCase();
    if (!m) return MSG.wrongCreds;
    if (m.includes('invalid login credentials')) return MSG.wrongCreds;
    if (m.includes('email not confirmed')) return MSG.notConfirmed;
    if (m.includes('password') && (m.includes('at least') || m.includes('characters') || m.includes('weak'))) return MSG.weakPassword;
    if (m.includes('invalid') && m.includes('email')) return MSG.invalidEmail;
    if (m.includes('rate limit') || m.includes('too many')) return MSG.rateLimit;
    return MSG.generic;
  };

  // Administrator: faqat server tekshiradigan ADMIN_PASSWORD orqali (Supabase'da admin emailini
  // ro'yxatdan o'tkazib admin bo'lib olishning oldini olish uchun)
  if (isAdminUser(cleanEmail)) {
    if (await verifyAdminPassword(password)) {
      return {
        success: true,
        user: {
          id: 'admin-otabek',
          email: ADMIN_EMAIL,
          user_metadata: { full_name: "Otabek Jo'rayev (Bosh Administrator)", is_admin: true },
        },
        isAdmin: true,
      };
    }
    return { success: false, isAdmin: false, error: MSG.adminWrong };
  }

  try {
    // 1. Avval signIn qilishga urinib ko'ramiz
    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (!signInError && signInData?.session) {
      const server = await establishServerSession(signInData.session.access_token);
      if (!server.ok) {
        return { success: false, isAdmin: false, error: MSG.serverSession };
      }
      return { success: true, user: signInData.user, isAdmin: false };
    }

    // 2. Foydalanuvchi hali ro'yxatdan o'tmagan bo'lsa — signUp
    if (signInError && (signInError.message.includes('Invalid login credentials') || signInError.status === 400)) {
      const redirectBase = typeof window !== 'undefined' && window.location.hostname === 'localhost'
        ? window.location.origin
        : 'https://elrizonasiya.vercel.app';

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${redirectBase}/login`,
          data: { full_name: cleanEmail.split('@')[0] },
        },
      });

      if (!signUpError && signUpData?.session) {
        const server = await establishServerSession(signUpData.session.access_token);
        if (server.ok) {
          return { success: true, user: signUpData.user, isAdmin: false };
        }
        // Ro'yxatdan o'tildi, lekin server sessiyasi ochilmadi — "parol noto'g'ri" deb chalg'itmaymiz
        return { success: false, isAdmin: false, error: MSG.serverSession };
      }

      if (!signUpError && signUpData?.user && !signUpData.session) {
        return {
          success: false,
          isAdmin: false,
          error: MSG.notConfirmed,
        };
      }

      if (signUpError) {
        return { success: false, isAdmin: false, error: localize(signUpError.message) };
      }
    }

    return {
      success: false,
      isAdmin: false,
      error: localize(signInError?.message),
    };
  } catch (err: any) {
    console.warn('authenticateWithSupabase error:', err?.message);
    return {
      success: false,
      isAdmin: false,
      error: MSG.generic,
    };
  }
}

/**
 * Tizimdan chiqish
 */
export async function signOutFromSupabase() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {
    console.error("Server logout error:", e);
  }
  try {
    await supabase.auth.signOut();
  } catch (e) {
    console.error("Supabase signOut error:", e);
  }
}

// ==============================================================================
// SERVER SESSIYASI (HttpOnly cookie). Ma'lumotlarni o'zgartirish faqat server API orqali.
// ==============================================================================

/** Server API ga JSON so'rov (cookie avtomatik yuboriladi) */
async function api<T = any>(path: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; data: T | null; error?: string; raw?: any }> {
  try {
    const res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
    let json: any = null;
    try {
      json = await res.json();
    } catch {}
    return {
      ok: res.ok && json?.ok !== false,
      status: res.status,
      data: (json?.data ?? json) as T,
      error: json?.error,
      raw: json,
    };
  } catch (err: any) {
    return { ok: false, status: 0, data: null, error: err?.message || 'network_error' };
  }
}

/** Supabase Auth (email yoki Google) tokeni orqali server sessiyasini ochish */
export async function establishServerSession(accessToken?: string | null): Promise<{ ok: boolean; role?: 'admin' | 'user' }> {
  if (!accessToken) return { ok: false };
  const res = await api<{ role: 'admin' | 'user' }>('/api/auth/supabase', 'POST', { access_token: accessToken });
  return { ok: res.ok, role: res.data?.role };
}

/** Joriy server sessiyasi (rol faqat server tomonidan belgilanadi) */
export async function fetchServerSession(): Promise<{ email: string; role: 'admin' | 'user'; tgUsername?: string | null } | null> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
    const json = await res.json();
    return json?.ok ? json.session : null;
  } catch {
    return null;
  }
}

/**
 * Supabase ulanishini tekshirish
 */
export async function checkSupabaseConnection(): Promise<boolean> {
  try {
    const { error } = await supabase.from('products').select('id').limit(1);
    if (!error || error.code === 'PGRST116' || error.message.includes('permission')) {
      return true;
    }
    return true;
  } catch {
    return false;
  }
}

// ==============================================================================
// 1. ORDERS / BUYURTMALAR (nasiya_orders)
// ==============================================================================

export async function saveOrderToSupabase(orderPayload: {
  contractNumber?: string;
  customerName: string;
  pinfl?: string;
  phone: string;
  city?: string;
  address: string;
  totalPrice: number;
  monthlyPayment?: number;
  paymentMode: string;
  installmentMonths?: number;
  items: any[];
  scoringScore?: number;
  status: string;
  promoCode?: string;
  discountAmount?: number;
  cashbackEarned?: number;
  cashbackSpent?: number;
  phoneVerification?: string;
  tgInitData?: string;
}) {
  const res = await api('/api/orders', 'POST', orderPayload);
  if (!res.ok) {
    console.warn('Buyurtmani saqlashda xatolik:', res.error);
    return { success: false, error: res.error, status: res.status, details: res.data as any };
  }
  return {
    success: true,
    data: res.data,
    status: res.status,
    cashbackBalance: typeof res.raw?.cashbackBalance === 'number' ? (res.raw.cashbackBalance as number) : null,
  };
}

/** Faqat admin uchun: barcha buyurtmalar. Oddiy foydalanuvchiga bo'sh ro'yxat qaytadi. */
/** Admin: barcha buyurtmalar. mine = true — tizimga kirgan mijozning o'z buyurtmalari */
export async function fetchOrdersFromSupabase(mine = false): Promise<Order[]> {
  try {
    const res = await api<any[]>(mine ? '/api/orders?mine=1' : '/api/orders', 'GET');
    const data = res.ok && Array.isArray(res.data) ? res.data : null;
    if (!data) return [];
    return data.map((d: any) => ({
      id: d.id ? `ord-${d.id}` : `ord-${Date.now()}`,
      contractNumber: d.contract_number || `ELR-${Date.now().toString().slice(-6)}`,
      customerName: d.customer_name || 'Mijoz',
      customerPhone: d.phone || '',
      pinfl: d.pinfl || '',
      deliveryAddress: d.address || '',
      totalPrice: Number(d.total_price) || 0,
      monthlyPayment: Number(d.monthly_payment) || 0,
      installmentMonths: Number(d.installment_months) || 12,
      scoringScore: Number(d.scoring_score) || 750,
      status: d.status || 'scoring_approved',
      createdAt: d.created_at || new Date().toISOString(),
      paymentMode: d.payment_mode || 'installment',
      items: Array.isArray(d.items) ? d.items : [],
      appliedPromoCode: d.promo_code,
      discountAmount: Number(d.discount_amount) || 0,
      cashbackEarned: Number(d.cashback_earned) || 0,
      cashbackSpent: Number(d.cashback_spent) || 0,
    }));
  } catch {
    return [];
  }
}

export async function updateOrderStatusInSupabase(contractNumber: string, status: string): Promise<boolean> {
  const res = await api('/api/orders', 'PATCH', { contractNumber, status });
  return res.ok;
}

export async function deleteOrderFromSupabase(contractNumber: string): Promise<boolean> {
  const res = await api(`/api/orders?contractNumber=${encodeURIComponent(contractNumber)}`, 'DELETE');
  return res.ok;
}

// ==============================================================================
// 2. PRODUCTS / TOVARLAR (products)
// ==============================================================================

export function mapProductFromSupabase(d: any): Product {
  return {
    id: d.id,
    title: d.title || '',
    slug: d.slug || (d.title ? d.title.toLowerCase().replace(/\s+/g, '-') : ''),
    price: Number(d.price) || 0,
    originalPrice: d.original_price ? Number(d.original_price) : undefined,
    discountPercentage: d.discount_percentage ? Number(d.discount_percentage) : undefined,
    rating: Number(d.rating) || 5.0,
    reviewsCount: Number(d.reviews_count) || 0,
    images: Array.isArray(d.images) && d.images.length > 0 ? d.images : ['https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=800'],
    categoryId: d.category_id || 'cat-smartphones',
    categoryName: d.category_name || 'Smartfonlar va gadjetlar',
    inStock: d.in_stock !== false,
    // 0 qoldiq haqiqiy qiymat: uni 10 ga aylantirib yubormaslik kerak (tugagan tovar sotuvda ko'rinib qolardi)
    stockCount: d.stock_count === null || d.stock_count === undefined || !Number.isFinite(Number(d.stock_count))
      ? 10
      : Number(d.stock_count),
    isBestSeller: Boolean(d.is_best_seller),
    isWeeklyOffer: Boolean(d.is_weekly_offer),
    hasZeroDown: d.has_zero_down !== false,
    maxMonths: (d.max_months as 3 | 6 | 12 | 24) || 24,
    tags: Array.isArray(d.tags) ? d.tags : [],
    specs: typeof d.specs === 'object' && d.specs !== null ? d.specs : {},
    description: d.description || '',
    deliveryDays: Number(d.delivery_days) || 1,
    sku: d.sku || `ELR-${Date.now().toString().slice(-4)}`,
    colors: Array.isArray(d.colors) ? d.colors : undefined,
    storageOptions: Array.isArray(d.storage_options) ? d.storage_options : undefined,
  };
}

export function mapProductToSupabase(p: Product): any {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    price: p.price,
    original_price: p.originalPrice || null,
    discount_percentage: p.discountPercentage || null,
    rating: p.rating || 5.0,
    reviews_count: p.reviewsCount || 0,
    images: p.images || [],
    category_id: p.categoryId,
    category_name: p.categoryName,
    in_stock: p.inStock,
    stock_count: typeof p.stockCount === 'number' && Number.isFinite(p.stockCount) ? p.stockCount : 10,
    is_best_seller: p.isBestSeller || false,
    is_weekly_offer: p.isWeeklyOffer || false,
    has_zero_down: p.hasZeroDown !== false,
    max_months: p.maxMonths || 24,
    tags: p.tags || [],
    specs: p.specs || {},
    description: p.description || '',
    delivery_days: p.deliveryDays || 1,
    sku: p.sku || '',
    colors: p.colors || [],
    storage_options: p.storageOptions || [],
  };
}

export async function fetchProductsFromSupabase(): Promise<Product[] | null> {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn("Supabase products fetch warning:", error.message);
      return null;
    }
    if (!data) return [];
    return data.map(mapProductFromSupabase);
  } catch (err: any) {
    console.warn("Supabase products fetch error:", err?.message);
    return null;
  }
}

export async function saveProductToSupabase(product: Product): Promise<{ success: boolean; error?: string }> {
  const res = await api('/api/products', 'POST', { product: mapProductToSupabase(product) });
  if (!res.ok) {
    console.warn("Tovarni saqlashda xatolik:", res.error);
    return { success: false, error: res.error };
  }
  return { success: true };
}

export async function updateProductInSupabase(productId: string, updates: Partial<Product>): Promise<{ success: boolean; error?: string }> {
  try {
    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.slug !== undefined) payload.slug = updates.slug;
    if (updates.price !== undefined) payload.price = updates.price;
    if (updates.originalPrice !== undefined) payload.original_price = updates.originalPrice;
    if (updates.discountPercentage !== undefined) payload.discount_percentage = updates.discountPercentage;
    if (updates.rating !== undefined) payload.rating = updates.rating;
    if (updates.reviewsCount !== undefined) payload.reviews_count = updates.reviewsCount;
    if (updates.images !== undefined) payload.images = updates.images;
    if (updates.categoryId !== undefined) payload.category_id = updates.categoryId;
    if (updates.categoryName !== undefined) payload.category_name = updates.categoryName;
    if (updates.inStock !== undefined) payload.in_stock = updates.inStock;
    if (updates.stockCount !== undefined) payload.stock_count = updates.stockCount;
    if (updates.isBestSeller !== undefined) payload.is_best_seller = updates.isBestSeller;
    if (updates.isWeeklyOffer !== undefined) payload.is_weekly_offer = updates.isWeeklyOffer;
    if (updates.hasZeroDown !== undefined) payload.has_zero_down = updates.hasZeroDown;
    if (updates.maxMonths !== undefined) payload.max_months = updates.maxMonths;
    if (updates.tags !== undefined) payload.tags = updates.tags;
    if (updates.specs !== undefined) payload.specs = updates.specs;
    if (updates.description !== undefined) payload.description = updates.description;
    if (updates.deliveryDays !== undefined) payload.delivery_days = updates.deliveryDays;
    if (updates.sku !== undefined) payload.sku = updates.sku;
    if (updates.colors !== undefined) payload.colors = updates.colors;
    if (updates.storageOptions !== undefined) payload.storage_options = updates.storageOptions;

    payload.updated_at = new Date().toISOString();

    const res = await api('/api/products', 'PATCH', { id: productId, updates: payload });
    if (!res.ok) {
      console.warn("Tovarni yangilashda xatolik:", res.error);
      return { success: false, error: res.error };
    }
    return { success: true };
  } catch (err: any) {
    console.warn("Supabase update product error:", err?.message);
    return { success: false, error: err?.message };
  }
}

export async function deleteProductFromSupabase(productId: string): Promise<{ success: boolean; error?: string }> {
  const res = await api(`/api/products?id=${encodeURIComponent(productId)}`, 'DELETE');
  if (!res.ok) {
    console.warn("Tovarni o'chirishda xatolik:", res.error);
    return { success: false, error: res.error };
  }
  return { success: true };
}

/** Faqat admin: bazada tovar bo'lmasa boshlang'ich ro'yxatni yuklash */
export async function seedInitialProductsToSupabase(products: Product[]): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('products').select('id').limit(1);
    if (!error && (!data || data.length === 0)) {
      const res = await api('/api/products', 'POST', { seed: products.map(mapProductToSupabase) });
      return res.ok;
    }
    return true;
  } catch {
    return false;
  }
}

// ==============================================================================
// 3. USER PROFILES / FOYDALANUVCHILAR (user_profiles)
// ==============================================================================

/** Sessiya egasining keshbek tarixi (serverdagi yagona manba) */
export async function fetchMyCashbackHistory(): Promise<CashbackTransaction[] | null> {
  const res = await api<any>('/api/profile', 'GET');
  if (!res.ok || !Array.isArray(res.raw?.cashbackTransactions)) return null;
  return res.raw.cashbackTransactions.map((t: any) => ({
    id: String(t.id),
    orderId: t.order_id || undefined,
    type: t.type === 'spent' ? 'spent' : 'earned',
    amount: Number(t.amount) || 0,
    date: t.created_at || new Date().toISOString(),
    description: t.description || '',
  }));
}

/** Telefon raqamiga SMS kod yuborish (kod serverda yaratiladi) */
export async function requestPhoneOtp(phone: string): Promise<
  { ok: true; challenge: string; demoCode?: string } | { ok: false; error: string }
> {
  const res = await api<any>('/api/otp/send', 'POST', { phone });
  if (!res.ok || !res.raw?.challenge) return { ok: false, error: res.error || 'otp_failed' };
  return { ok: true, challenge: res.raw.challenge, demoCode: res.raw.demo ? String(res.raw.demoCode) : undefined };
}

/** SMS kodni tekshirish: muvaffaqiyatli bo'lsa buyurtma uchun token qaytadi */
export async function verifyPhoneOtp(challenge: string, code: string): Promise<
  { ok: true; verification: string } | { ok: false; error: string }
> {
  const res = await api<any>('/api/otp/verify', 'POST', { challenge, code });
  if (!res.ok || !res.raw?.verification) return { ok: false, error: res.error || 'wrong_code' };
  return { ok: true, verification: res.raw.verification };
}

// ---------- Promokodlar (admin) ----------
const mapPromo = (d: any): PromoCode => ({
  id: d.id,
  code: d.code,
  discountType: d.discount_type,
  discountValue: Number(d.discount_value),
  description: d.description,
  minOrderAmount: Number(d.min_order_amount) || 0,
  expiresAt: d.expires_at || undefined,
  isActive: Boolean(d.is_active),
  usageCount: Number(d.usage_count) || 0,
});

export async function fetchAllPromoCodesAdmin(): Promise<PromoCode[] | null> {
  const res = await api<any[]>('/api/promo-codes', 'GET');
  return res.ok && Array.isArray(res.data) ? res.data.map(mapPromo) : null;
}

export async function savePromoCodeToServer(promo: PromoCode): Promise<{ ok: boolean; error?: string }> {
  const res = await api('/api/promo-codes', 'POST', promo);
  return { ok: res.ok, error: res.error };
}

export async function deletePromoCodeFromServer(id: string): Promise<boolean> {
  const res = await api(`/api/promo-codes?id=${encodeURIComponent(id)}`, 'DELETE');
  return res.ok;
}

/** Faqat sessiya egasining o'z profili (email parametri moslik uchun qoldirilgan) */
export async function fetchUserProfileFromSupabase(email: string): Promise<User | null> {
  try {
    const res = await api<any>('/api/profile', 'GET');
    const data = res.ok ? res.data : null;
    if (!data || (email && String(data.email || '').trim().toLowerCase() !== email.trim().toLowerCase())) return null;

    return {
      id: data.id,
      email: data.email,
      fullName: data.full_name || '',
      phone: data.phone || '',
      city: data.city || 'Toshkent',
      address: data.address || '',
      passportOrPinfl: data.passport_or_pinfl || '',
      avatarUrl: data.avatar_url || '',
      scoringLimit: Number(data.scoring_limit) || 0,
      usedLimit: Number(data.used_limit) || 0,
      cashbackBalance: Number(data.cashback_balance) || 0,
      loyaltyCardNumber: data.loyalty_card_number || '',
      isAdmin: Boolean(data.is_admin),
      role: data.role || (data.is_admin ? 'admin' : 'user'),
      isVerified: true,
    };
  } catch {
    return null;
  }
}

export async function saveUserProfileToSupabase(user: User): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanEmail = user.email.trim().toLowerCase();
    const payload = {
      id: user.id || `usr-${Date.now()}`,
      email: cleanEmail,
      full_name: user.fullName,
      phone: user.phone || '',
      city: user.city || 'Toshkent',
      address: user.address || '',
      passport_or_pinfl: user.passportOrPinfl || '',
      avatar_url: user.avatarUrl || '',
      scoring_limit: user.scoringLimit || 0,
      used_limit: user.usedLimit || 0,
      cashback_balance: user.cashbackBalance || 0,
      loyalty_card_number: user.loyaltyCardNumber || '',
      is_admin: Boolean(user.isAdmin),
      role: user.role || (user.isAdmin ? 'admin' : 'user'),
      updated_at: new Date().toISOString(),
    };

    // is_admin / role server tomonidan sessiyadan belgilanadi (brauzer qiymati e'tiborsiz qoldiriladi)
    const res = await api('/api/profile', 'PUT', payload);
    if (!res.ok) {
      if (res.status !== 401) console.warn("Profilni saqlashda xatolik:", res.error);
      return { success: false, error: res.error };
    }
    return { success: true };
  } catch (err: any) {
    console.warn("Supabase saveUserProfile exception:", err?.message);
    return { success: false, error: err?.message };
  }
}

// ==============================================================================
// 4. PRODUCT REVIEWS / SHARHLAR (product_reviews)
// ==============================================================================

export async function fetchReviewsFromSupabase(): Promise<Record<string, Review[]> | null> {
  try {
    const { data, error } = await supabase
      .from('product_reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (error || !data) return null;

    const map: Record<string, Review[]> = {};
    data.forEach((r: any) => {
      const rev: Review = {
        id: r.id,
        productId: r.product_id,
        userName: r.user_name,
        rating: Number(r.rating) || 5,
        comment: r.comment,
        createdAt: r.created_at,
        verifiedPurchase: Boolean(r.verified_purchase),
        likesCount: Number(r.likes_count) || 0,
        images: Array.isArray(r.images) ? r.images : [],
        status: r.status || 'approved',
      };
      if (!map[r.product_id]) map[r.product_id] = [];
      map[r.product_id].push(rev);
    });

    return map;
  } catch {
    return null;
  }
}

export async function saveReviewToSupabase(review: Review): Promise<{ success: boolean; error?: string }> {
  try {
    const basePayload = {
      id: review.id,
      product_id: review.productId,
      user_name: review.userName,
      rating: review.rating,
      comment: review.comment,
      verified_purchase: review.verifiedPurchase !== false,
      likes_count: review.likesCount || 0,
      created_at: review.createdAt || new Date().toISOString(),
    };

    const res = await api('/api/reviews', 'POST', { ...basePayload, images: review.images || [] });
    if (!res.ok) {
      console.warn("Sharhni saqlashda xatolik:", res.error);
      return { success: false, error: res.error };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message };
  }
}

export async function deleteReviewFromSupabase(reviewId: string): Promise<boolean> {
  const res = await api(`/api/reviews?id=${encodeURIComponent(reviewId)}`, 'DELETE');
  return res.ok;
}

// ==============================================================================
// 5. CASHBACK TRANSACTIONS / JAMG'ARMA KARTA (cashback_transactions)
// ==============================================================================

// Keshbek tranzaksiyalari faqat server API (/api/profile, /api/orders) orqali o'qiladi va yoziladi.
// Avvalgi anon-kalit bilan to'g'ridan-to'g'ri o'qish/yozish funksiyalari (ishlatilmagan) olib tashlandi.

// ==============================================================================
// 6. PROMO CODES (promo_codes)
// ==============================================================================

export async function fetchPromoCodesFromSupabase(): Promise<PromoCode[] | null> {
  try {
    const { data, error } = await supabase
      .from('promo_codes')
      .select('*')
      .eq('is_active', true);

    if (error || !data) return null;

    return data.map(mapPromo);
  } catch {
    return null;
  }
}

// ==============================================================================
// 7. REALTIME OBSERVER (Supabase Realtime Live Sync)
// ==============================================================================

export function setupSupabaseRealtime(handlers: {
  onOrdersChange?: () => void;
  onProductsChange?: () => void;
  onReviewsChange?: () => void;
  onProfilesChange?: () => void;
}) {
  const channel = supabase
    .channel('elrizo-realtime-channel')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'nasiya_orders' }, () => {
      handlers.onOrdersChange?.();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => {
      handlers.onProductsChange?.();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'product_reviews' }, () => {
      handlers.onReviewsChange?.();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_profiles' }, () => {
      handlers.onProfilesChange?.();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

-- =============================================================================
-- ELRIZO — Asosiy jadvallar va xavfsiz server funksiyalari
-- =============================================================================
-- Supabase > SQL Editor'da bir marta ishga tushiring. Qayta ishga tushirish xavfsiz.
-- Bu fayl supabase_schema.sql O'RNIGA ishlatiladi: undagi "hamma hamma narsani qila oladi"
-- qoidalari va auth.users triggeri bu yerda YO'Q.
--
-- Xavfsizlik modeli:
--   * Mahsulotlar, toifalar, sharhlar, faol promokodlar — hamma faqat O'QIY oladi.
--   * Profillar, keshbek, buyurtmalar, to'lovlar — brauzerdan umuman ko'rinmaydi.
--   * Har qanday YOZISH faqat server orqali (SUPABASE_SERVICE_ROLE_KEY).
-- =============================================================================

-- ---------- 1. MAHSULOTLAR ----------
CREATE TABLE IF NOT EXISTS public.products (
    id                  TEXT PRIMARY KEY,
    sku                 TEXT,
    title               TEXT NOT NULL,
    slug                TEXT NOT NULL,
    price               NUMERIC NOT NULL DEFAULT 0 CHECK (price >= 0),
    original_price      NUMERIC,
    discount_percentage INTEGER,
    rating              NUMERIC DEFAULT 5.0,
    reviews_count       INTEGER DEFAULT 0,
    images              JSONB DEFAULT '[]'::jsonb,
    category_id         TEXT,
    category_name       TEXT,
    in_stock            BOOLEAN DEFAULT true,
    stock_count         INTEGER DEFAULT 10 CHECK (stock_count >= 0),
    is_best_seller      BOOLEAN DEFAULT false,
    is_weekly_offer     BOOLEAN DEFAULT false,
    has_zero_down       BOOLEAN DEFAULT true,
    max_months          INTEGER DEFAULT 24,
    tags                JSONB DEFAULT '[]'::jsonb,
    specs               JSONB DEFAULT '{}'::jsonb,
    description         TEXT DEFAULT '',
    delivery_days       INTEGER DEFAULT 1,
    colors              JSONB DEFAULT '[]'::jsonb,
    storage_options     JSONB DEFAULT '[]'::jsonb,
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    updated_at          TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category_id);

-- ---------- 2. TOIFALAR ----------
CREATE TABLE IF NOT EXISTS public.categories (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    slug          TEXT NOT NULL UNIQUE,
    icon_name     TEXT,
    image         TEXT,
    item_count    INTEGER DEFAULT 0,
    subcategories JSONB DEFAULT '[]'::jsonb,
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ---------- 3. PROMOKODLAR ----------
CREATE TABLE IF NOT EXISTS public.promo_codes (
    id               TEXT PRIMARY KEY,
    code             TEXT UNIQUE NOT NULL,
    discount_type    TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value   NUMERIC NOT NULL CHECK (discount_value > 0),
    description      TEXT,
    min_order_amount NUMERIC DEFAULT 0,
    expires_at       TIMESTAMPTZ,
    is_active        BOOLEAN DEFAULT true,
    usage_count      INTEGER DEFAULT 0,
    created_at       TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.promo_codes ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- Saytdagi mavjud promokodlar (src/data/promoCodes.ts bilan bir xil)
INSERT INTO public.promo_codes (id, code, discount_type, discount_value, description, min_order_amount, is_active) VALUES
  ('promo-welcome10', 'WELCOME10', 'percentage', 10,     'Yangi mijozlar uchun 10% chegirma', 0, true),
  ('promo-elrizo15',  'ELRIZO15',  'percentage', 15,     'ELRIZO maxsus aksiyasi — 15% chegirma', 0, true),
  ('promo-super500',  'SUPER500',  'fixed',      500000, '3 000 000 so''mdan yuqori xaridga 500 000 so''m sovg''a', 3000000, true),
  ('promo-bahor20',   'BAHOR20',   'percentage', 20,     'Bahoriy katta chegirma 20%', 0, true)
ON CONFLICT (id) DO NOTHING;

-- ---------- 4. FOYDALANUVCHI PROFILLARI ----------
CREATE TABLE IF NOT EXISTS public.user_profiles (
    id                  TEXT PRIMARY KEY,
    email               TEXT UNIQUE NOT NULL,
    full_name           TEXT NOT NULL DEFAULT '',
    phone               TEXT,
    city                TEXT DEFAULT 'Toshkent',
    address             TEXT,
    passport_or_pinfl   TEXT,
    avatar_url          TEXT,
    scoring_limit       NUMERIC DEFAULT 0,
    used_limit          NUMERIC DEFAULT 0,
    cashback_balance    NUMERIC DEFAULT 0 CHECK (cashback_balance >= 0),
    loyalty_card_number TEXT,
    is_admin            BOOLEAN DEFAULT false,
    role                TEXT DEFAULT 'user',
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    updated_at          TIMESTAMPTZ DEFAULT NOW()
);

-- ---------- 5. KESHBEK TARIXI ----------
CREATE TABLE IF NOT EXISTS public.cashback_transactions (
    id          TEXT PRIMARY KEY,
    order_id    TEXT,
    user_email  TEXT,
    type        TEXT NOT NULL CHECK (type IN ('earned', 'spent', 'refund')),
    amount      NUMERIC NOT NULL DEFAULT 0 CHECK (amount >= 0),
    description TEXT NOT NULL,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cashback_user ON public.cashback_transactions (user_email, created_at DESC);

-- ---------- 6. SHARHLAR ----------
CREATE TABLE IF NOT EXISTS public.product_reviews (
    id                TEXT PRIMARY KEY,
    product_id        TEXT NOT NULL,
    user_name         TEXT NOT NULL,
    rating            INTEGER NOT NULL DEFAULT 5 CHECK (rating BETWEEN 1 AND 5),
    comment           TEXT NOT NULL,
    verified_purchase BOOLEAN DEFAULT true,
    likes_count       INTEGER DEFAULT 0,
    created_at        TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON public.product_reviews (product_id);

-- ---------- 7. BUYURTMALAR: egasi va telefon tasdiqlanganligi ----------
ALTER TABLE public.nasiya_orders ADD COLUMN IF NOT EXISTS user_email TEXT;
ALTER TABLE public.nasiya_orders ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN DEFAULT false;
CREATE INDEX IF NOT EXISTS idx_nasiya_orders_user_email ON public.nasiya_orders (user_email, created_at DESC);

-- ---------- 8. updated_at avtomatik ----------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();
DROP TRIGGER IF EXISTS trg_user_profiles_updated_at ON public.user_profiles;
CREATE TRIGGER trg_user_profiles_updated_at BEFORE UPDATE ON public.user_profiles FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ---------- 9. ATOMAR SERVER FUNKSIYALARI ----------
-- Keshbekni yechish: balans yetmasa hech narsa o'zgarmaydi va NULL qaytadi.
-- Bitta UPDATE ichida tekshirish va yechish — parallel buyurtmalar balansni manfiy qila olmaydi.
CREATE OR REPLACE FUNCTION public.spend_cashback(p_email TEXT, p_amount NUMERIC)
RETURNS NUMERIC AS $$
    UPDATE public.user_profiles
       SET cashback_balance = cashback_balance - p_amount
     WHERE email = lower(p_email) AND p_amount > 0 AND cashback_balance >= p_amount
 RETURNING cashback_balance;
$$ LANGUAGE sql;

-- Keshbek qo'shish (profil bo'lmasa yaratiladi)
CREATE OR REPLACE FUNCTION public.add_cashback(p_email TEXT, p_amount NUMERIC)
RETURNS NUMERIC AS $$
    INSERT INTO public.user_profiles (id, email, cashback_balance)
    VALUES (lower(p_email), lower(p_email), GREATEST(p_amount, 0))
    ON CONFLICT (email) DO UPDATE
       SET cashback_balance = public.user_profiles.cashback_balance + GREATEST(p_amount, 0)
 RETURNING cashback_balance;
$$ LANGUAGE sql;

-- Ombordagi qoldiqni kamaytirish (manfiyga tushmaydi)
CREATE OR REPLACE FUNCTION public.decrement_stock(p_id TEXT, p_qty INTEGER)
RETURNS INTEGER AS $$
    UPDATE public.products
       SET stock_count = GREATEST(0, stock_count - GREATEST(p_qty, 0)),
           in_stock    = (stock_count - GREATEST(p_qty, 0)) > 0
     WHERE id = p_id
 RETURNING stock_count;
$$ LANGUAGE sql;

-- Promokod ishlatilganlar sonini oshirish
CREATE OR REPLACE FUNCTION public.increment_promo_usage(p_code TEXT)
RETURNS VOID AS $$
    UPDATE public.promo_codes SET usage_count = usage_count + 1 WHERE upper(code) = upper(p_code);
$$ LANGUAGE sql;

-- Funksiyalarni faqat server (service_role) chaqira oladi
REVOKE ALL ON FUNCTION public.spend_cashback(TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.add_cashback(TEXT, NUMERIC) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decrement_stock(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_promo_usage(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spend_cashback(TEXT, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.add_cashback(TEXT, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.decrement_stock(TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_promo_usage(TEXT) TO service_role;

-- ---------- 10. ROW LEVEL SECURITY ----------
ALTER TABLE public.products              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashback_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nasiya_orders         ENABLE ROW LEVEL SECURITY;

-- Eski "hamma uchun hamma narsa" qoidalari (agar bo'lsa) olib tashlanadi
DROP POLICY IF EXISTS "categories_all_access"            ON public.categories;
DROP POLICY IF EXISTS "products_all_access"              ON public.products;
DROP POLICY IF EXISTS "nasiya_orders_all_access"         ON public.nasiya_orders;
DROP POLICY IF EXISTS "user_profiles_all_access"         ON public.user_profiles;
DROP POLICY IF EXISTS "product_reviews_all_access"       ON public.product_reviews;
DROP POLICY IF EXISTS "cashback_transactions_all_access" ON public.cashback_transactions;
DROP POLICY IF EXISTS "promo_codes_all_access"           ON public.promo_codes;

-- Ommaviy O'QISH
DROP POLICY IF EXISTS "products_public_read" ON public.products;
CREATE POLICY "products_public_read" ON public.products FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read" ON public.categories FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "product_reviews_public_read" ON public.product_reviews;
CREATE POLICY "product_reviews_public_read" ON public.product_reviews FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "promo_codes_public_read_active" ON public.promo_codes;
CREATE POLICY "promo_codes_public_read_active" ON public.promo_codes FOR SELECT TO anon, authenticated USING (is_active = true);
-- user_profiles, cashback_transactions, nasiya_orders uchun qoida YO'Q — brauzer ularni ko'rmaydi.
-- Nomi noma'lum eski qoidalar ham qolmasligi uchun shaxsiy jadvallardagi BARCHA qoidalar o'chiriladi
DO $
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT tablename, policyname FROM pg_policies
              WHERE schemaname = 'public' AND tablename IN ('nasiya_orders', 'user_profiles', 'cashback_transactions')
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
    END LOOP;
END $;

-- ---------- 11. Realtime (mahsulot o'zgarsa saytda darhol yangilanadi) ----------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'products') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'product_reviews') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.product_reviews;
    END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

-- Tekshirish:
-- SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;

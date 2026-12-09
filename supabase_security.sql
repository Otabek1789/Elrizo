-- =============================================================================
-- ELRIZO — Ma'lumotlar bazasi xavfsizligi (RLS)
-- =============================================================================
-- MUHIM TARTIB:
--   1) Avval yangi kodni deploy qiling va Vercel'da SUPABASE_SERVICE_ROLE_KEY ni qo'ying.
--   2) Sayt ishlayotganini tekshiring (admin panel, buyurtma berish).
--   3) Shundan KEYIN ushbu faylni Supabase > SQL Editor'da ishga tushiring.
-- Agar tartib buzilsa, eski kod brauzerdan bazaga yoza olmay qoladi.
--
-- Natija:
--   * Tovarlar, kategoriyalar, sharhlar, faol promo-kodlar — hamma O'QIY oladi.
--   * Buyurtmalar, profillar, keshbek — brauzerdan umuman ko'rinmaydi.
--   * Har qanday YOZISH faqat server orqali (service_role kaliti RLS'ni chetlab o'tadi).
-- =============================================================================

-- Eski "hamma hamma narsani qila oladi" qoidalarini o'chirish
DROP POLICY IF EXISTS "categories_all_access" ON public.categories;
DROP POLICY IF EXISTS "products_all_access" ON public.products;
DROP POLICY IF EXISTS "nasiya_orders_all_access" ON public.nasiya_orders;
DROP POLICY IF EXISTS "user_profiles_all_access" ON public.user_profiles;
DROP POLICY IF EXISTS "product_reviews_all_access" ON public.product_reviews;
DROP POLICY IF EXISTS "cashback_transactions_all_access" ON public.cashback_transactions;
DROP POLICY IF EXISTS "promo_codes_all_access" ON public.promo_codes;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nasiya_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashback_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

-- Ommaviy o'qish (faqat SELECT)
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "products_public_read" ON public.products;
CREATE POLICY "products_public_read" ON public.products
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "product_reviews_public_read" ON public.product_reviews;
CREATE POLICY "product_reviews_public_read" ON public.product_reviews
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "promo_codes_public_read_active" ON public.promo_codes;
CREATE POLICY "promo_codes_public_read_active" ON public.promo_codes
  FOR SELECT TO anon, authenticated USING (is_active = true);

-- nasiya_orders, user_profiles, cashback_transactions uchun anon/authenticated qoidasi YO'Q:
-- RLS yoqilgan va qoida bo'lmasa — brauzerdan hech narsa o'qib/yozib bo'lmaydi.

-- Tekshirish: quyidagi so'rov faqat *_public_read* qoidalarini ko'rsatishi kerak
-- SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;

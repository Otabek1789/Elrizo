-- =============================================================================
-- ELRIZO — Shaxsiy jadvallardagi barcha ochiq qoidalarni olib tashlash
-- =============================================================================
-- Supabase > SQL Editor'da ishga tushiring. Qayta ishga tushirish xavfsiz.
--
-- Muammo: nasiya_orders jadvalida eski (nomi noma'lum) qoida qolgan va u Telegram bot
-- foydalanuvchilari yozuvlarini (ism, chat ID) brauzerdan o'qishga ruxsat beradi.
-- Bu skript quyidagi jadvallardagi BARCHA qoidalarni nomidan qat'i nazar o'chiradi.
-- RLS yoqilgan qoladi, demak bu jadvallarni faqat server (service_role) o'qiy oladi.
-- =============================================================================
DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN
        SELECT tablename, policyname
          FROM pg_policies
         WHERE schemaname = 'public'
           AND tablename IN ('nasiya_orders', 'user_profiles', 'cashback_transactions', 'payment_transactions')
    LOOP
        EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
        RAISE NOTICE 'O''chirildi: %.%', r.tablename, r.policyname;
    END LOOP;
END $$;

ALTER TABLE public.nasiya_orders         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashback_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions  ENABLE ROW LEVEL SECURITY;

-- Tekshirish: quyidagi so'rov 0 qator qaytarishi kerak
SELECT tablename, policyname FROM pg_policies
 WHERE schemaname = 'public'
   AND tablename IN ('nasiya_orders', 'user_profiles', 'cashback_transactions', 'payment_transactions');

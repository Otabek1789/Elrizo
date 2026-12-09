-- =============================================================================
-- ELRIZO — To'lov tranzaksiyalari jadvali (Payme / Click)
-- =============================================================================
-- Supabase > SQL Editor'da bir marta ishga tushiring. Qayta ishga tushirish xavfsiz.
--
-- Nega kerak: ilgari tranzaksiyalar faqat server xotirasida saqlanardi. Vercel har
-- so'rovni boshqa serverda bajarishi mumkin, shuning uchun Payme'ning Perform/Check
-- so'rovlari tranzaksiyani "topa olmay" qolardi.
--
-- Xavfsizlik: RLS yoqilgan va hech qanday policy yo'q — jadvalni faqat server
-- (SUPABASE_SERVICE_ROLE_KEY) o'qiy va yoza oladi. Brauzerdan ko'rinmaydi.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.payment_transactions (
    provider            TEXT        NOT NULL CHECK (provider IN ('payme', 'click', 'uzumpay')),
    provider_trans_id   TEXT        NOT NULL,
    contract_number     TEXT        NOT NULL,
    amount              BIGINT      NOT NULL,          -- so'm
    amount_tiyin        BIGINT,                        -- Payme yuborgan aniq summa (tiyin)
    state               INTEGER     NOT NULL,          -- provayderga xos holat (Payme: 1, 2, -1, -2)
    status              TEXT        NOT NULL CHECK (status IN ('pending', 'completed', 'cancelled', 'failed')),
    reason              TEXT,
    created_at_ms       BIGINT      NOT NULL,          -- Payme talab qiladigan millisekund vaqtlar
    performed_at_ms     BIGINT,
    cancelled_at_ms     BIGINT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (provider, provider_trans_id)
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_contract ON public.payment_transactions (contract_number, created_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_payment_tx_created  ON public.payment_transactions (provider, created_at_ms);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
-- Ataylab policy qo'shilmaydi: anon/authenticated rollari hech narsa qila olmaydi.
REVOKE ALL ON public.payment_transactions FROM anon, authenticated;

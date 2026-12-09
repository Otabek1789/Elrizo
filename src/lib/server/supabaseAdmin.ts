// FAQAT SERVERDA ishlatiladi.
// service_role kaliti RLS qoidalarini chetlab o'tadi, shuning uchun u hech qachon brauzerga chiqmasligi kerak.
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://bdpmekcxbfeydodkyrbn.supabase.co';

let adminClient: SupabaseClient | null = null;
let anonClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (adminClient) return adminClient;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    // O'tish davri uchun: kalit qo'yilmaguncha anon kalit bilan ishlaydi.
    // supabase_security.sql qo'llanilgandan keyin bu rejimda yozish ishlamaydi!
    console.warn('SUPABASE_SERVICE_ROLE_KEY sozlanmagan: anon kalit ishlatilmoqda');
    return getSupabaseAnon();
  }
  adminClient = createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return adminClient;
}

export function getSupabaseAnon(): SupabaseClient {
  if (anonClient) return anonClient;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  anonClient = createClient(SUPABASE_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return anonClient;
}

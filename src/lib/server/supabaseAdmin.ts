// FAQAT SERVERDA ishlatiladi.
// service_role kaliti RLS qoidalarini chetlab o'tadi, shuning uchun u hech qachon brauzerga chiqmasligi kerak.
import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'https://bdpmekcxbfeydodkyrbn.supabase.co';

// anon kaliti ommaviy (brauzer kodida ham bor), shuning uchun zaxira qiymat sifatida saqlash xavfsiz.
// Vercel Preview muhitida integratsiya o'zgaruvchilari bo'lmasa ham ishlashi uchun.
const PUBLIC_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJkcG1la2N4YmZleWRvZGt5cmJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIwNjI1NzcsImV4cCI6MjEwNzYzODU3N30.Ykj64EUX08JYpb0YMQFtjeVhtiyJU3pEnxqkA4tOt9E';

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
  anonClient = createClient(SUPABASE_URL, PUBLIC_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return anonClient;
}

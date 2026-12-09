import { jsonClearSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST() {
  return jsonClearSession({ ok: true });
}

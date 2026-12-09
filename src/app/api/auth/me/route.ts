import { getSession } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = getSession(req);
  if (!session) return Response.json({ ok: false, session: null });
  return Response.json({
    ok: true,
    session: {
      email: session.email,
      role: session.role,
      tgUsername: session.tgUsername || null,
    },
  });
}

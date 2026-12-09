// Oddiy xotiradagi so'rov cheklovchi. Serverless'da har bir instansiya uchun alohida ishlaydi,
// lekin ommaviy urinishlar (brute-force, spam) narxini sezilarli oshiradi.
const buckets = new Map<string, { count: number; reset: number }>();

export function getClientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
}

/** true qaytarsa — limit oshib ketgan */
export function isRateLimited(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    }
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

export function tooManyRequests(): Response {
  return Response.json(
    { ok: false, error: 'too_many_requests', description: "Juda ko'p so'rov. Birozdan so'ng urinib ko'ring." },
    { status: 429 }
  );
}

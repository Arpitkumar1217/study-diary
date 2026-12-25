const DEFAULT_URL = 'https://eftucxsmbqwobctnhpod.supabase.co';
const DEFAULT_KEY = 'sb_publishable_VhtX494eaDtGTJtQhmK20Q_apJAIIYt';

export default async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const url = (process.env.SUPABASE_URL || DEFAULT_URL).replace(/\/$/, '');
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_KEY;

  try {
    const r = await fetch(`${url}/auth/v1/health`, {
      headers: { apikey: key },
    });
    const body = await r.json().catch(() => ({}));
    return res.status(r.ok ? 200 : 502).json({
      ok: r.ok,
      provider: 'supabase',
      status: r.status,
      authVersion: body.version || null,
    });
  } catch {
    return res.status(502).json({ ok: false, provider: 'supabase', error: 'Unreachable' });
  }
}

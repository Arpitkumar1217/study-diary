export default function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  return res.status(200).json({
    ok: true,
    service: 'study-diary-api',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
}

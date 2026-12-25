import { computeAnalytics } from '../backend/core.js';

export default function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const range = (req.query && req.query.range) || body.range || '30';
  const data = body.data && typeof body.data === 'object' ? body.data : body;
  return res.status(200).json(computeAnalytics(data, range));
}

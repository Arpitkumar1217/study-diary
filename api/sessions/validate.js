import { validateSessionDuration } from '../../backend/core.js';

export default function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  return res.status(200).json(validateSessionDuration(body.durationSecs));
}

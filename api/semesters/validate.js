import { validateSemesterStart } from '../../backend/core.js';

export default function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = validateSemesterStart(body);
  return res.status(result.status).json(result);
}

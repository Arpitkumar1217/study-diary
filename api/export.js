import { buildExport } from '../backend/core.js';

export default function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const format = (req.query && req.query.format) || body.format || 'json';
  const data = body.data && typeof body.data === 'object' ? body.data : body;
  const out = buildExport(data, format);
  res.setHeader('Content-Type', out.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
  return res.status(200).send(out.body);
}

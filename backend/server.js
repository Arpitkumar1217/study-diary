/**
 * Study Diary — Standalone Local Full-Stack Server (Zero dependencies!)
 * Serves:
 *   GET  /api/health
 *   POST /api/analytics?range=30|90|all
 *   POST /api/semesters/validate
 *   POST /api/sessions/validate
 *   POST /api/export?format=json|csv
 *   GET  /api/state           (optional local persistence: backend/data/state.json)
 *   PUT  /api/state
 *   Static frontend assets    (index.html, styles.css, js/*)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeAnalytics,
  validateSemesterStart,
  validateSessionDuration,
  buildExport,
} from './core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

const PORT = Number(process.env.PORT) || 4000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const ALLOWED_STATIC_FILES = new Set([
  '/index.html',
  '/styles.css',
  '/manifest.webmanifest',
  '/icons/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/js/api-client.js',
  '/js/ui-shell.js',
  '/js/supabase-client.js',
]);

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, data) {
  setSecurityHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, reqPath) {
  const mapped = reqPath === '/' ? '/index.html' : reqPath;
  if (!ALLOWED_STATIC_FILES.has(mapped)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  const fullPath = path.resolve(ROOT_DIR, '.' + mapped);
  if (!fullPath.startsWith(ROOT_DIR + path.sep) || !fs.existsSync(fullPath)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  const ext = path.extname(fullPath);
  setSecurityHeaders(res);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    setSecurityHeaders(res);
    res.writeHead(204);
    return res.end();
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        service: 'study-diary-backend',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
      });
    }

    if (pathname === '/api/analytics' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const range = url.searchParams.get('range') || body.range || '30';
      const data = body.data && typeof body.data === 'object' ? body.data : body;
      return sendJson(res, 200, computeAnalytics(data, range));
    }

    if (pathname === '/api/semesters/validate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = validateSemesterStart(body);
      return sendJson(res, result.status, result);
    }

    if (pathname === '/api/sessions/validate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = validateSessionDuration(body.durationSecs);
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/export' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const format = url.searchParams.get('format') || body.format || 'json';
      const data = body.data && typeof body.data === 'object' ? body.data : body;
      const out = buildExport(data, format);
      setSecurityHeaders(res);
      res.writeHead(200, {
        'Content-Type': out.contentType,
        'Content-Disposition': `attachment; filename="${out.filename}"`,
      });
      return res.end(out.body);
    }

    if (pathname === '/api/state' && req.method === 'GET') {
      if (!fs.existsSync(STATE_FILE)) return sendJson(res, 200, { exists: false, data: null });
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      return sendJson(res, 200, { exists: true, data: raw });
    }

    if (pathname === '/api/state' && req.method === 'PUT') {
      const body = await readJsonBody(req);
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(body, null, 2), 'utf8');
      return sendJson(res, 200, { ok: true, savedAt: new Date().toISOString() });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Unknown API route' });
    }

    if (req.method === 'GET') {
      return serveStatic(res, pathname);
    }

    return sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    const status = err && err.status ? err.status : 500;
    const message = status < 500 ? err.message : 'Internal server error';
    return sendJson(res, status, { error: message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Study Diary backend listening on http://${HOST}:${PORT}`);
});

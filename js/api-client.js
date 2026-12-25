/**
 * Study Diary — Lightweight REST API Client.
 * Talks to /api/* (Vercel serverless functions or local backend/server.js).
 * Fails gracefully when opened offline / via file:// so core Firebase sync never breaks.
 */
(function () {
  const BASE = (window.STUDY_DIARY_API_BASE || '').replace(/\/$/, '');

  async function req(path, opts) {
    if (window.location.protocol === 'file:' && !BASE) {
      return null;
    }
    try {
      const res = await fetch(BASE + path, opts);
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await res.json() : await res.text();
      return { ok: res.ok, status: res.status, data };
    } catch {
      return null;
    }
  }

  window.StudyDiaryAPI = {
    async health() {
      return req('/api/health', { method: 'GET' });
    },
    async analytics(studyData, range) {
      const q = range ? '?range=' + encodeURIComponent(range) : '';
      return req('/api/analytics' + q, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: studyData, range: range || '30' }),
      });
    },
    async validateSemesterStart(payload) {
      return req('/api/semesters/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    },
    async validateSessionDuration(durationSecs) {
      return req('/api/sessions/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ durationSecs }),
      });
    },
    async exportData(studyData, format) {
      const fmt = format === 'csv' ? 'csv' : 'json';
      const r = await req('/api/export?format=' + fmt, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: studyData, format: fmt }),
      });
      if (!r || !r.ok || typeof r.data !== 'string') return r;
      const blob = new Blob([r.data], {
        type: fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `study-diary-${fmt === 'csv' ? 'sessions.csv' : 'backup.json'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return r;
    },
  };
})();

# Study Diary

Personal study diary for daily targets, timed focus sessions, semester lock-in tracking, and calendar records — designed in an **Obsidian Slate & Sage-Teal** dark interface for both desktop and mobile.

## Structure

- `index.html` — Lean application shell and Firebase sync wiring
- `styles.css` — Full design token & responsive layout stylesheet (extracted from `index.html`)
- `js/ui-shell.js` — Top-nav popovers, 2-tab Quick Add drawer, and interactive Hairline SVG figure
- `js/api-client.js` — Lightweight REST API client (`window.StudyDiaryAPI`) with graceful offline/static fallback
- `backend/core.js` — Shared zero-dependency computation & validation engine
- `backend/server.js` — Standalone local Node.js server (`http://127.0.0.1:4000`)
- `api/` — Vercel serverless functions reusing `backend/core.js`

## Local full-stack run

Requires **Node.js 18+** (no `npm install` needed):

```bash
npm start
```

Open `http://127.0.0.1:4000`.

## API Endpoints

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check |
| `POST` | `/api/analytics?range=30\|90\|all` | Compute day map, streaks, KPIs, subject breakdown, and 30-day trend |
| `POST` | `/api/semesters/validate` | Enforce one-active-semester lock-in rule |
| `POST` | `/api/sessions/validate` | Validate minimum focus session duration |
| `POST` | `/api/export?format=json\|csv` | Export study records as downloadable JSON or CSV |
| `GET`/`PUT` | `/api/state` | Optional local JSON persistence (standalone server only) |

## Deployment

Deploys directly on Vercel — `api/*.js` runs as serverless functions alongside the static frontend (`index.html`, `styles.css`, `js/*`).

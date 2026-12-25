/**
 * Study Diary — shared pure computation & validation engine.
 * Zero dependencies. Used by both:
 *   - Standalone local server (backend/server.js)
 *   - Vercel serverless endpoints (api/*.js)
 */

const ALL_SEM_NUMS = [1, 2, 3, 4, 5, 6, 7, 8];
const SESSION_MIN_SECS = 1800;

export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isValidDateStr(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function safeArr(v) {
  return Array.isArray(v) ? v : [];
}

function safeObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function shiftDate(ds, deltaDays) {
  const dt = new Date(`${ds}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function dayDiff(a, b) {
  const da = new Date(`${a}T00:00:00Z`).getTime();
  const db = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((db - da) / 86400000);
}

/**
 * Aggregate all meaningful study activity by YYYY-MM-DD.
 */
export function computeDayMap(raw) {
  const d = safeObj(raw);
  const map = {};
  const ensure = (ds) => {
    if (!map[ds]) {
      map[ds] = { secs: 0, sessions: 0, targetsDone: 0, fixedDone: 0, tasksDone: 0, bySubject: {} };
    }
    return map[ds];
  };

  for (const s of safeArr(d.sessions)) {
    if (!s || !isValidDateStr(s.date)) continue;
    const secs = Math.max(0, Number(s.durationSecs) || 0);
    const cell = ensure(s.date);
    cell.secs += secs;
    cell.sessions += 1;
    const sid = String(s.subjectId || s.subjectName || 'general');
    cell.bySubject[sid] = (cell.bySubject[sid] || 0) + secs;
  }

  const targetsBySubj = safeObj(d.targets);
  for (const list of Object.values(targetsBySubj)) {
    for (const t of safeArr(list)) {
      if (!t || !t.done) continue;
      const ds = isValidDateStr(t.doneDate) ? t.doneDate : t.date;
      if (isValidDateStr(ds)) ensure(ds).targetsDone += 1;
    }
  }

  const ftDone = safeObj(d.fixedTargetDone);
  for (const [ds, subjMap] of Object.entries(ftDone)) {
    if (!isValidDateStr(ds)) continue;
    let cnt = 0;
    for (const items of Object.values(safeObj(subjMap))) {
      for (const done of Object.values(safeObj(items))) {
        if (done) cnt += 1;
      }
    }
    if (cnt > 0) ensure(ds).fixedDone += cnt;
  }

  for (const task of safeArr(d.tasks)) {
    if (!task || !task.done) continue;
    const ds = isValidDateStr(task.doneDate) ? task.doneDate : task.date;
    if (isValidDateStr(ds)) ensure(ds).tasksDone += 1;
  }

  return map;
}

export function isDayActive(cell) {
  if (!cell) return false;
  return cell.secs > 0 || cell.targetsDone > 0 || cell.fixedDone > 0 || cell.tasksDone > 0;
}

export function computeStreaks(dayMap, tod = todayISO()) {
  const activeDates = Object.keys(dayMap).filter((ds) => isDayActive(dayMap[ds])).sort();
  if (!activeDates.length) return { current: 0, longest: 0 };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < activeDates.length; i++) {
    if (dayDiff(activeDates[i - 1], activeDates[i]) === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }

  let current = 0;
  let cursor = isDayActive(dayMap[tod]) ? tod : shiftDate(tod, -1);
  while (isDayActive(dayMap[cursor])) {
    current += 1;
    cursor = shiftDate(cursor, -1);
  }
  return { current, longest };
}

export function computeTodayStats(raw, tod = todayISO()) {
  const d = safeObj(raw);
  const subjects = safeArr(d.subjects);
  const ftDoneToday = safeObj(safeObj(d.fixedTargetDone)[tod]);
  const fixedTargets = safeObj(d.fixedTargets);
  const targets = safeObj(d.targets);

  let pendingTargets = 0;
  let doneToday = 0;
  let totalTargetsToday = 0;
  const overdueTargets = [];

  for (const s of subjects) {
    if (!s || !s.id) continue;
    const sFt = safeArr(fixedTargets[s.id]);
    const sFtDone = safeObj(ftDoneToday[s.id]);
    for (const ft of sFt) {
      totalTargetsToday += 1;
      if (sFtDone[ft.id]) doneToday += 1;
      else pendingTargets += 1;
    }
    for (const t of safeArr(targets[s.id])) {
      if (!t || !isValidDateStr(t.date)) continue;
      if (t.done) {
        const dd = isValidDateStr(t.doneDate) ? t.doneDate : t.date;
        if (dd === tod) {
          doneToday += 1;
          totalTargetsToday += 1;
        }
      } else if (t.date <= tod) {
        pendingTargets += 1;
        totalTargetsToday += 1;
        if (t.date < tod) {
          overdueTargets.push({
            id: t.id,
            text: t.text,
            date: t.date,
            subj: s.name || 'Subject',
            color: s.color || '#4ecdc4',
          });
        }
      }
    }
  }

  return { pendingTargets, doneToday, totalTargetsToday, overdueTargets };
}

export function computeAnalytics(raw, range = '30', tod = todayISO()) {
  const d = safeObj(raw);
  const dayMap = computeDayMap(d);
  const streaks = computeStreaks(dayMap, tod);
  const todayStats = computeTodayStats(d, tod);

  const normalizedRange = range === '90' || range === 'all' ? range : '30';
  const fromDate =
    normalizedRange === 'all'
      ? '0000-01-01'
      : shiftDate(tod, -(Number(normalizedRange) - 1));

  const entries = Object.entries(dayMap).filter(([ds]) => ds >= fromDate && ds <= tod);
  const totalSecs = entries.reduce((sum, [, c]) => sum + c.secs, 0);
  const totalSessions = entries.reduce((sum, [, c]) => sum + c.sessions, 0);
  const activeDays = entries.filter(([, c]) => isDayActive(c)).length;
  const targetsDone = entries.reduce((sum, [, c]) => sum + c.targetsDone, 0);
  const fixedDone = entries.reduce((sum, [, c]) => sum + c.fixedDone, 0);
  const tasksDone = entries.reduce((sum, [, c]) => sum + c.tasksDone, 0);

  const spanDays =
    normalizedRange === 'all'
      ? Math.max(1, entries.length ? dayDiff(entries.map(([ds]) => ds).sort()[0], tod) + 1 : 1)
      : Number(normalizedRange);

  const todaySecs = (dayMap[tod] && dayMap[tod].secs) || 0;
  const avgSessionSecs = totalSessions > 0 ? Math.round(totalSecs / totalSessions) : 0;
  const consistencyPct = Math.min(100, Math.round((activeDays / spanDays) * 100));

  // Subject breakdown across sessions
  const subjectTotals = {};
  const subjNames = {};
  const subjColors = {};
  for (const s of safeArr(d.subjects)) {
    if (s && s.id) {
      subjNames[s.id] = s.name || 'Subject';
      subjColors[s.id] = s.color || '#4ecdc4';
    }
  }
  for (const s of safeArr(d.sessions)) {
    if (!s || !isValidDateStr(s.date) || s.date < fromDate || s.date > tod) continue;
    const key = String(s.subjectId || s.subjectName || 'general');
    subjectTotals[key] = {
      id: key,
      name: s.subjectName || subjNames[key] || 'General',
      color: subjColors[key] || '#4ecdc4',
      secs: ((subjectTotals[key] && subjectTotals[key].secs) || 0) + Math.max(0, Number(s.durationSecs) || 0),
      sessions: ((subjectTotals[key] && subjectTotals[key].sessions) || 0) + 1,
    };
  }
  const bySubject = Object.values(subjectTotals).sort((a, b) => b.secs - a.secs);

  // Charts series
  const dailyTrend30 = [];
  for (let i = 29; i >= 0; i--) {
    const ds = shiftDate(tod, -i);
    dailyTrend30.push({ date: ds, secs: (dayMap[ds] && dayMap[ds].secs) || 0 });
  }

  return {
    range: normalizedRange,
    today: tod,
    streaks,
    todayStats,
    summary: {
      totalSecs,
      totalHours: Math.round((totalSecs / 3600) * 10) / 10,
      totalSessions,
      activeDays,
      spanDays,
      todaySecs,
      avgSessionSecs,
      consistencyPct,
      targetsDone,
      fixedDone,
      tasksDone,
    },
    bySubject,
    dailyTrend30,
  };
}

/**
 * Server-side semester lock-in validation:
 * Any uncompleted semester (2–8) may start when none is active.
 * Once one semester is active, NO other semester may start until it is completed.
 */
export function validateSemesterStart(payload) {
  const { semesters, number, startDate, endDate } = safeObj(payload);
  const num = Number(number);
  if (!ALL_SEM_NUMS.includes(num)) {
    return { ok: false, status: 400, error: `Semester number must be one of ${ALL_SEM_NUMS.join(', ')}.` };
  }
  if (!isValidDateStr(startDate)) {
    return { ok: false, status: 400, error: 'Start date must be YYYY-MM-DD.' };
  }
  if (endDate && (!isValidDateStr(endDate) || endDate < startDate)) {
    return { ok: false, status: 400, error: 'End date must be YYYY-MM-DD and not before start date.' };
  }

  const list = safeArr(semesters);
  const existing = list.find((s) => Number(s.number) === num);
  if (existing && existing.status === 'completed') {
    return { ok: false, status: 409, error: `Semester ${num} is already completed.` };
  }
  const active = list.find((s) => s.status === 'active' && Number(s.number) !== num);
  if (active) {
    return {
      ok: false,
      status: 409,
      error: `${active.label || 'Semester ' + active.number} is locked in. Complete it before starting another.`,
      lockedBy: active.number,
    };
  }

  return {
    ok: true,
    status: 200,
    semester: {
      number: num,
      label: `Semester ${num}`,
      status: 'active',
      actualStartDate: startDate,
      plannedEndDate: endDate || null,
      locked: true,
    },
  };
}

export function validateSessionDuration(durationSecs, minSecs = SESSION_MIN_SECS) {
  const secs = Math.max(0, Number(durationSecs) || 0);
  const ready = secs >= minSecs;
  return {
    ok: ready,
    durationSecs: secs,
    remainingSecs: ready ? 0 : Math.max(0, minSecs - secs),
  };
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildExport(raw, format = 'json') {
  const d = safeObj(raw);
  const tod = todayISO();
  if (format === 'csv') {
    const rows = [['Date', 'Subject', 'Start time', 'Duration (min)', 'Notes']];
    for (const s of safeArr(d.sessions)) {
      if (!s) continue;
      rows.push([
        s.date || '',
        s.subjectName || s.subjectId || '',
        s.startTime || '',
        Math.round(((Number(s.durationSecs) || 0) / 60) * 10) / 10,
        (s.notes || '').replace(/\r?\n/g, ' '),
      ]);
    }
    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `study-diary-sessions-${tod}.csv`,
      body: rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n',
    };
  }

  return {
    contentType: 'application/json; charset=utf-8',
    filename: `study-diary-backup-${tod}.json`,
    body: JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        data: d,
        analytics: computeAnalytics(d, 'all', tod),
      },
      null,
      2
    ),
  };
}

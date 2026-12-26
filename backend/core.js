/**
 * Study Diary — shared pure computation & validation engine.
 * Zero dependencies. Used by both:
 *   - Standalone local server (backend/server.js)
 *   - Vercel serverless endpoints (api/*.js)
 *
 * Schema v2 terminology:
 *   - v1 `tasks`           -> v2 `goals`         (larger outcomes)
 *   - v1 `targets`         -> v2 `tasks`         (daily actionable activities)
 *   - v1 `fixedTargets`    -> v2 `fixedTasks`    (recurring daily items)
 *   - v1 `fixedTargetDone` -> v2 `fixedTaskDone`
 */

const ALL_SEM_NUMS = [1, 2, 3, 4, 5, 6, 7, 8];
const SESSION_MIN_SECS = 1800;
export const SESSION_MAX_SECS = 8 * 3600; // 8-hour automatic hard cap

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
 * Lossless, idempotent migration from schema v1 -> v2.
 * Guarded by `schemaVersion === 2` so v2 records are NEVER swapped twice.
 */
export function migratePayloadToV2(raw) {
  const src = safeObj(raw);
  if (src.schemaVersion === 2) {
    return {
      ...src,
      schemaVersion: 2,
      subjects: safeArr(src.subjects),
      goals: safeArr(src.goals),
      events: safeArr(src.events),
      tasks: safeObj(src.tasks),
      fixedTasks: safeObj(src.fixedTasks),
      fixedTaskDone: safeObj(src.fixedTaskDone),
      completedSubjects: safeArr(src.completedSubjects),
      semesters: safeArr(src.semesters),
      sessions: safeArr(src.sessions),
    };
  }

  const out = {};
  for (const [k, v] of Object.entries(src)) {
    if (['tasks', 'targets', 'fixedTargets', 'fixedTargetDone', 'completedSubjects', 'sessions', 'activeSession'].includes(k)) {
      continue;
    }
    out[k] = v;
  }

  out.schemaVersion = 2;
  out.subjects = safeArr(src.subjects);
  out.events = safeArr(src.events);
  out.semesters = safeArr(src.semesters);
  out.goals = safeArr(src.tasks);
  out.tasks = safeObj(src.targets);
  out.fixedTasks = safeObj(src.fixedTargets);
  out.fixedTaskDone = safeObj(src.fixedTargetDone);

  const mapItemType = (t) => (t === 'task' ? 'goal' : t === 'target' ? 'task' : t);

  out.completedSubjects = safeArr(src.completedSubjects).map((s) => {
    if (!s || typeof s !== 'object') return s;
    const copy = { ...s };
    const goalsSnap = Array.isArray(s.goalsSnapshot) ? s.goalsSnapshot : safeArr(s.snapshot);
    const tasksSnap = Array.isArray(s.tasksSnapshot) ? s.tasksSnapshot : safeArr(s.targetsSnapshot);
    copy.goalsSnapshot = goalsSnap;
    copy.tasksSnapshot = tasksSnap;
    copy.totalGoals = typeof s.totalGoals === 'number' ? s.totalGoals : (typeof s.totalTasks === 'number' ? s.totalTasks : goalsSnap.length);
    copy.doneGoals = typeof s.doneGoals === 'number' ? s.doneGoals : (typeof s.doneTasks === 'number' ? s.doneTasks : goalsSnap.filter((x) => x && x.done).length);
    copy.totalTasks = Array.isArray(s.targetsSnapshot)
      ? (typeof s.totalTargets === 'number' ? s.totalTargets : s.targetsSnapshot.length)
      : (typeof s.totalTasks === 'number' ? s.totalTasks : tasksSnap.length);
    copy.doneTasks = Array.isArray(s.targetsSnapshot)
      ? (typeof s.doneTargets === 'number' ? s.doneTargets : s.targetsSnapshot.filter((x) => x && x.done).length)
      : (typeof s.doneTasks === 'number' ? s.doneTasks : tasksSnap.filter((x) => x && x.done).length);
    return copy;
  });

  out.sessions = safeArr(src.sessions).map((sess) => {
    if (!sess || !Array.isArray(sess.targets)) return sess;
    return {
      ...sess,
      targets: sess.targets.map((it) => (it && typeof it === 'object' ? { ...it, type: mapItemType(it.type) } : it)),
    };
  });

  if (src.activeSession && typeof src.activeSession === 'object') {
    out.activeSession = Array.isArray(src.activeSession.targets)
      ? {
          ...src.activeSession,
          targets: src.activeSession.targets.map((it) => (it && typeof it === 'object' ? { ...it, type: mapItemType(it.type) } : it)),
        }
      : src.activeSession;
  } else {
    out.activeSession = null;
  }

  return out;
}

/**
 * Aggregate all meaningful study activity by YYYY-MM-DD.
 */
export function computeDayMap(raw) {
  const d = migratePayloadToV2(raw);
  const map = {};
  const ensure = (ds) => {
    if (!map[ds]) {
      map[ds] = { secs: 0, sessions: 0, tasksDone: 0, fixedDone: 0, goalsDone: 0, bySubject: {} };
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

  const tasksBySubj = safeObj(d.tasks);
  for (const list of Object.values(tasksBySubj)) {
    for (const t of safeArr(list)) {
      if (!t || !t.done) continue;
      const ds = isValidDateStr(t.doneDate) ? t.doneDate : t.date;
      if (isValidDateStr(ds)) ensure(ds).tasksDone += 1;
    }
  }

  const ftDone = safeObj(d.fixedTaskDone);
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

  for (const goal of safeArr(d.goals)) {
    if (!goal || !goal.done) continue;
    const ds = isValidDateStr(goal.doneDate) ? goal.doneDate : goal.date;
    if (isValidDateStr(ds)) ensure(ds).goalsDone += 1;
  }

  return map;
}

export function isDayActive(cell) {
  if (!cell) return false;
  return cell.secs > 0 || cell.tasksDone > 0 || cell.fixedDone > 0 || cell.goalsDone > 0;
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
  const d = migratePayloadToV2(raw);
  const subjects = safeArr(d.subjects);
  const ftDoneToday = safeObj(safeObj(d.fixedTaskDone)[tod]);
  const fixedTasks = safeObj(d.fixedTasks);
  const tasks = safeObj(d.tasks);

  let pendingTasks = 0;
  let doneToday = 0;
  let totalTasksToday = 0;
  const overdueTasks = [];

  for (const s of subjects) {
    if (!s || !s.id) continue;
    const sFt = safeArr(fixedTasks[s.id]);
    const sFtDone = safeObj(ftDoneToday[s.id]);
    for (const ft of sFt) {
      totalTasksToday += 1;
      if (sFtDone[ft.id]) doneToday += 1;
      else pendingTasks += 1;
    }
    for (const t of safeArr(tasks[s.id])) {
      if (!t || !isValidDateStr(t.date)) continue;
      if (t.done) {
        const dd = isValidDateStr(t.doneDate) ? t.doneDate : t.date;
        if (dd === tod) {
          doneToday += 1;
          totalTasksToday += 1;
        }
      } else if (t.date <= tod) {
        pendingTasks += 1;
        totalTasksToday += 1;
        if (t.date < tod) {
          overdueTasks.push({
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

  return { pendingTasks, doneToday, totalTasksToday, overdueTasks };
}

export function computeAnalytics(raw, range = '30', tod = todayISO()) {
  const d = migratePayloadToV2(raw);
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
  const tasksDone = entries.reduce((sum, [, c]) => sum + c.tasksDone, 0);
  const fixedDone = entries.reduce((sum, [, c]) => sum + c.fixedDone, 0);
  const goalsDone = entries.reduce((sum, [, c]) => sum + c.goalsDone, 0);

  const spanDays =
    normalizedRange === 'all'
      ? Math.max(1, entries.length ? dayDiff(entries.map(([ds]) => ds).sort()[0], tod) + 1 : 1)
      : Number(normalizedRange);

  const todaySecs = (dayMap[tod] && dayMap[tod].secs) || 0;
  const avgSessionSecs = totalSessions > 0 ? Math.round(totalSecs / totalSessions) : 0;
  const consistencyPct = Math.min(100, Math.round((activeDays / spanDays) * 100));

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
      tasksDone,
      fixedDone,
      goalsDone,
    },
    bySubject,
    dailyTrend30,
  };
}

/**
 * Semester date-marker validation.
 * Any semester (1–8) can be configured independently; dates are informational markers.
 */
export function validateSemesterStart(payload) {
  const { number, startDate, endDate } = safeObj(payload);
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

  return {
    ok: true,
    status: 200,
    semester: {
      number: num,
      label: `Semester ${num}`,
      status: 'active',
      actualStartDate: startDate,
      plannedEndDate: endDate || null,
    },
  };
}

export function validateSessionDuration(durationSecs, minSecs = SESSION_MIN_SECS, maxSecs = SESSION_MAX_SECS) {
  const raw = Math.max(0, Number(durationSecs) || 0);
  const capped = Math.min(raw, maxSecs);
  const ready = capped >= minSecs;
  return {
    ok: ready,
    durationSecs: capped,
    cappedAtMax: raw >= maxSecs,
    maxSecs,
    remainingSecs: ready ? 0 : Math.max(0, minSecs - capped),
  };
}

function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildExport(raw, format = 'json') {
  const d = migratePayloadToV2(raw);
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
        schemaVersion: 2,
        data: d,
        analytics: computeAnalytics(d, 'all', tod),
      },
      null,
      2
    ),
  };
}

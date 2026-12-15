const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

export function isCyclicSchedule(schedule) {
  return !!schedule && (schedule.mode === 'cycle' || schedule.mode === 'weekly_cycles');
}

export function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function civilWeekday(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDaysCivil(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function civilDiffDays(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

export function weekStartCivil(key) {
  return addDaysCivil(key, -((civilWeekday(key) + 6) % 7));
}

export function sortWeekdaysMondayFirst(days) {
  return [...new Set(days)].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
}

export function cycleWeekdays(schedule) {
  if (!isCyclicSchedule(schedule)) return [];
  if (schedule.mode === 'cycle') return sortWeekdaysMondayFirst(schedule.days || []);
  const set = [];
  for (const week of schedule.weeks || []) {
    if (!week || typeof week !== 'object') continue;
    for (const [k, v] of Object.entries(week)) {
      const n = Number(k);
      if (v && Number.isInteger(n) && n >= 0 && n <= 6) set.push(n);
    }
  }
  return sortWeekdaysMondayFirst(set);
}

export function cycleSteps(schedule, activeRoutineIds) {
  if (!isCyclicSchedule(schedule)) return [];
  const active = activeRoutineIds instanceof Set ? activeRoutineIds : new Set(activeRoutineIds || []);
  if (schedule.mode === 'cycle') {
    const out = [];
    for (const routineId of schedule.sequence || []) {
      if (!active.has(routineId)) continue;
      out.push({ routineId, stepIndex: out.length });
    }
    return out;
  }
  const out = [];
  const weeks = schedule.weeks || [];
  for (let weekIndex = 0; weekIndex < weeks.length; weekIndex++) {
    const week = weeks[weekIndex] || {};
    for (const weekday of MONDAY_FIRST) {
      const routineId = week[String(weekday)];
      if (!routineId || !active.has(routineId)) continue;
      out.push({ routineId, weekIndex, weekday, stepIndex: out.length });
    }
  }
  return out;
}

export function countMatchingDays(startDay, endDayExclusive, weekdaysSet) {
  if (!isValidDateKey(startDay) || !isValidDateKey(endDayExclusive) || endDayExclusive <= startDay) return 0;
  const set = weekdaysSet instanceof Set ? weekdaysSet : new Set(weekdaysSet || []);
  if (!set.size) return 0;
  const total = civilDiffDays(startDay, endDayExclusive);
  const fullWeeks = Math.floor(total / 7);
  const rem = total % 7;
  let count = fullWeeks * set.size;
  const startWd = civilWeekday(startDay);
  for (let i = 0; i < rem; i++) {
    if (set.has((startWd + i) % 7)) count++;
  }
  return count;
}

export function schedulesDateRangeOverlap(a, b) {
  const aStart = a?.startDate || '0001-01-01';
  const aEnd = a?.endDate || '9999-12-31';
  const bStart = b?.startDate || '0001-01-01';
  const bEnd = b?.endDate || '9999-12-31';
  return aStart <= bEnd && bStart <= aEnd;
}

function defaultWorkoutDay(w) {
  const s = w?.payload?.startedAt ?? w?.started_at;
  if (s == null) return null;
  const ms = typeof s === 'number' ? s : Date.parse(s);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function workoutTimestamp(w) {
  const s = w?.payload?.endedAt ?? w?.payload?.startedAt ?? w?.ended_at ?? w?.started_at;
  if (typeof s === 'number') return s;
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : 0;
}

function workoutRoutineId(w) {
  return w?.payload?.routineId ?? w?.routine_id ?? null;
}

function wrapIndex(n, len) {
  return ((n % len) + len) % len;
}

function applyAdjustmentToCursor(cursor, adj, len) {
  if (adj.type === 'skip') return wrapIndex(cursor + 1, len);
  if (adj.type === 'set_next' && Number.isInteger(adj.stepIndex)) return wrapIndex(adj.stepIndex, len);
  return cursor;
}

function weeklyCyclesBaseStep(schedule, steps, day) {
  const weeks = schedule.weeks || [];
  if (!weeks.length) return -1;
  const anchorMonday = weekStartCivil(schedule.startDate);
  const weekDiff = Math.floor(civilDiffDays(anchorMonday, weekStartCivil(day)) / 7);
  const weekIndex = wrapIndex(weekDiff, weeks.length);
  const wd = civilWeekday(day);
  const targetId = weeks[weekIndex]?.[String(wd)];
  if (!targetId) return -1;
  return steps.findIndex(s => s.weekIndex === weekIndex && s.weekday === wd && s.routineId === targetId);
}

function nearestWeeklyCycleStep(schedule, steps, day) {
  for (let offset = 0; offset < 7; offset++) {
    const idx = weeklyCyclesBaseStep(schedule, steps, addDaysCivil(day, offset));
    if (idx >= 0) return idx;
  }
  return 0;
}

function resolveCalendarDay({ schedule, steps, byId, day, adjustments, canUndo, lastAdjustment }) {
  const wd = civilWeekday(day);
  let stepIndex = -1;

  if (schedule.mode === 'cycle') {
    const trainingDays = new Set(schedule.days || []);
    if (!trainingDays.has(wd)) return null;
    const baseAtDay = countMatchingDays(schedule.startDate, day, trainingDays) % steps.length;
    let offset = 0;
    for (const adj of adjustments) {
      if (adj.date > day) break;
      if (adj.type === 'skip') {
        offset = wrapIndex(offset + 1, steps.length);
      } else if (adj.type === 'set_next' && Number.isInteger(adj.stepIndex)) {
        const baseAtAdj = countMatchingDays(schedule.startDate, adj.date, trainingDays) % steps.length;
        offset = wrapIndex(adj.stepIndex - baseAtAdj, steps.length);
      }
    }
    stepIndex = wrapIndex(baseAtDay + offset, steps.length);
  } else {
    const baseAtDay = weeklyCyclesBaseStep(schedule, steps, day);
    if (baseAtDay < 0) return null;
    let offset = 0;
    for (const adj of adjustments) {
      if (adj.date > day) break;
      if (adj.type === 'skip') {
        offset = wrapIndex(offset + 1, steps.length);
      } else if (adj.type === 'set_next' && Number.isInteger(adj.stepIndex)) {
        const baseAtAdj = nearestWeeklyCycleStep(schedule, steps, adj.date);
        offset = wrapIndex(adj.stepIndex - baseAtAdj, steps.length);
      }
    }
    stepIndex = wrapIndex(baseAtDay + offset, steps.length);
  }

  const routine = byId.get(steps[stepIndex].routineId);
  if (!routine) return null;
  const nextStepIndex = wrapIndex(stepIndex + 1, steps.length);
  return {
    routine,
    stepIndex,
    totalSteps: steps.length,
    nextRoutineId: steps[nextStepIndex]?.routineId || null,
    time: schedule.time,
    plannedMinutes: schedule.plannedMinutes ?? routine.payload?.plannedMinutes ?? null,
    advanceMode: schedule.advanceMode || 'completion',
    mode: schedule.mode,
    canUndo,
    lastAdjustment
  };
}

export function resolveCycleDay({ schedule, groupRoutines = [], history = [], day, today = null, getWorkoutDay }) {
  if (!isCyclicSchedule(schedule) || !isValidDateKey(day) || !isValidDateKey(schedule.startDate)) return null;
  if (day < schedule.startDate) return null;
  if (schedule.endDate && day > schedule.endDate) return null;

  const byId = new Map(groupRoutines.map(r => [r.id, r]));
  const activeIds = new Set(byId.keys());
  const steps = cycleSteps(schedule, activeIds);
  if (!steps.length) return null;

  const workoutDayOf = getWorkoutDay || defaultWorkoutDay;
  const adjustments = [...(schedule.adjustments || [])]
    .filter(a => a && isValidDateKey(a.date))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
  const lastAdjustment = adjustments.length ? adjustments[adjustments.length - 1] : null;

  const groupWorkouts = [];
  for (const w of history || []) {
    const rid = workoutRoutineId(w);
    if (!rid || !activeIds.has(rid)) continue;
    const wd = workoutDayOf(w);
    if (!wd || wd < schedule.startDate || (schedule.endDate && wd > schedule.endDate)) continue;
    groupWorkouts.push({
      kind: 'workout',
      day: wd,
      ts: workoutTimestamp(w),
      routineId: rid,
      workout: w
    });
  }
  groupWorkouts.sort((a, b) => a.day.localeCompare(b.day) || a.ts - b.ts);

  const canUndo = !!lastAdjustment && !groupWorkouts.some(w => w.ts > (lastAdjustment.createdAt || 0));

  if (schedule.advanceMode === 'calendar') {
    return resolveCalendarDay({ schedule, steps, byId, day, adjustments, canUndo, lastAdjustment });
  }

  const trainingDays = new Set(cycleWeekdays(schedule));
  if (!trainingDays.has(civilWeekday(day))) return null;

  const refToday = isValidDateKey(today) ? today : day;
  const events = [
    ...adjustments.map(a => ({ kind: 'adj', day: a.date, ts: a.createdAt || 0, adj: a })),
    ...groupWorkouts
  ].sort((a, b) => a.day.localeCompare(b.day) || a.ts - b.ts || (a.kind === 'adj' ? -1 : 1));

  let stepIndex = 0;

  if (day <= refToday) {
    const dayWorkouts = groupWorkouts.filter(w => w.day === day);
    let cursor = 0;
    if (dayWorkouts.length) {
      const firstTs = dayWorkouts[0].ts;
      for (const ev of events) {
        if (ev.day > day) break;
        if (ev.day === day && (ev.kind !== 'adj' || ev.ts > firstTs)) break;
        if (ev.kind === 'adj') {
          cursor = applyAdjustmentToCursor(cursor, ev.adj, steps.length);
        } else if (steps[cursor]?.routineId === ev.routineId) {
          cursor = wrapIndex(cursor + 1, steps.length);
        }
      }
      if (steps[cursor]?.routineId === dayWorkouts[0].routineId) {
        stepIndex = cursor;
      } else {
        const matchIdx = steps.findIndex(s => s.routineId === dayWorkouts[0].routineId);
        stepIndex = matchIdx >= 0 ? matchIdx : cursor;
      }
    } else {
      for (const ev of events) {
        if (ev.day > day) break;
        if (ev.kind === 'adj') {
          cursor = applyAdjustmentToCursor(cursor, ev.adj, steps.length);
        } else if (ev.day < day && steps[cursor]?.routineId === ev.routineId) {
          cursor = wrapIndex(cursor + 1, steps.length);
        }
      }
      stepIndex = cursor;
    }
  } else {
    let baseCursor = 0;
    for (const ev of events) {
      if (ev.day > refToday) break;
      if (ev.kind === 'adj') {
        baseCursor = applyAdjustmentToCursor(baseCursor, ev.adj, steps.length);
      } else if (steps[baseCursor]?.routineId === ev.routineId) {
        baseCursor = wrapIndex(baseCursor + 1, steps.length);
      }
    }

    const todayWorkouts = groupWorkouts.filter(w => w.day === refToday);
    let todayPending = 0;
    if (!todayWorkouts.length && refToday >= schedule.startDate && (!schedule.endDate || refToday <= schedule.endDate) && trainingDays.has(civilWeekday(refToday))) {
      const todayRoutine = byId.get(steps[baseCursor]?.routineId);
      const todayEx = (todayRoutine?.payload?.scheduleExceptions || []).find(x => x.originalDate === refToday);
      const handledElsewhere = !!todayEx && (todayEx.cancelled || todayEx.date !== refToday);
      if (!handledElsewhere) todayPending = 1;
    }

    let pos = refToday < schedule.startDate ? schedule.startDate : addDaysCivil(refToday, 1);
    let cur = wrapIndex(baseCursor + todayPending, steps.length);
    for (const adj of adjustments) {
      if (adj.date <= refToday) continue;
      if (adj.date > day) break;
      if (adj.date > pos) {
        cur = wrapIndex(cur + countMatchingDays(pos, adj.date, trainingDays), steps.length);
        pos = adj.date;
      }
      cur = applyAdjustmentToCursor(cur, adj, steps.length);
    }
    if (day > pos) {
      cur = wrapIndex(cur + countMatchingDays(pos, day, trainingDays), steps.length);
    }
    stepIndex = cur;
  }

  const routine = byId.get(steps[stepIndex]?.routineId);
  if (!routine) return null;
  const nextStepIndex = wrapIndex(stepIndex + 1, steps.length);
  return {
    routine,
    stepIndex,
    totalSteps: steps.length,
    nextRoutineId: steps[nextStepIndex]?.routineId || null,
    time: schedule.time,
    plannedMinutes: schedule.plannedMinutes ?? routine.payload?.plannedMinutes ?? null,
    advanceMode: schedule.advanceMode || 'completion',
    mode: schedule.mode,
    canUndo,
    lastAdjustment
  };
}

export function appendCycleAdjustment(schedule, adjustment) {
  if (!isCyclicSchedule(schedule)) throw Error('Rotina não usa ciclo.');
  const existing = [...(schedule.adjustments || [])];
  if (existing.length >= 200) throw Error('Limite de ajustes do ciclo.');
  return { ...schedule, adjustments: [...existing, adjustment] };
}

export function undoCycleAdjustment(schedule) {
  if (!isCyclicSchedule(schedule)) throw Error('Rotina não usa ciclo.');
  const existing = [...(schedule.adjustments || [])];
  if (!existing.length) return schedule;
  existing.pop();
  return { ...schedule, adjustments: existing };
}

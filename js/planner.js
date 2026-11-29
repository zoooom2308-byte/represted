// Represted planner: recovery model, template choice, time recommendation, session builder.
// Pure functions — no network, no DOM — so they are easy to test.
import { SPORTS, AREA_NAMES, describeMain } from './sports.js';

const TAU_H = 40;               // fatigue decay constant in hours (≈70% gone after 48 h)
const HOUR = 3.6e6;

export const dateKey = d => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };
const round5 = n => Math.round(n / 5) * 5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const listWords = arr => arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
const are = names => (names.length > 1 || /s\b|s \(/.test(names[0] || '')) ? 'are' : 'is';
const HARD = new Set(['tempo', 'intervals', 'long', 'speed']);

const done = ws => ws.filter(w => w.status === 'done');

/** Readiness 0–100 per area for the given sport. */
export function readiness(sportKey, workouts, now = new Date()) {
  const sport = SPORTS[sportKey];
  const fat = Object.fromEntries(sport.areas.map(a => [a, 0]));
  for (const w of workouts.filter(w => w.status === 'done' || w.status === 'extra')) {   // extra = logged activities outside the plan
    const h = (now - new Date(w.created_at)) / HOUR;
    if (h < 0) continue;
    const k = Math.exp(-h / TAU_H);
    for (const [a, v] of Object.entries(w.load || {})) if (a in fat) fat[a] += v * k;
  }
  return Object.fromEntries(sport.areas.map(a => [a, Math.round(clamp(100 - fat[a], 0, 100))]));
}

export const WINDOW_READY = 85;   // a workout window opens when the session's main muscles reach this
/**
 * First moment from `from` (stepping 30 min, up to `maxH` hours) when `test(t)` says the window is open.
 * Returns a Date, or null if it doesn't open in that time.
 */
export function windowOpens(test, from, maxH = 120) {
  for (let m = 0; m <= maxH * 60; m += 30) {
    const t = new Date(+from + m * 60e3);
    if (test(t)) return t;
  }
  return null;
}

export const readinessWord =v => v < 60 ? 'Recovering' : v < 85 ? 'Almost' : 'Ready';
export const readinessClass = v => v < 60 ? 'low' : v < 85 ? 'mid' : '';

function consecutiveDaysBefore(workouts, today) {
  const days = new Set(done(workouts).map(w => w.day));
  let n = 0, d = addDays(today, -1);
  while (days.has(dateKey(d))) { n++; d = addDays(d, -1); }
  return n;
}

function doneThisWeek(workouts, today) {
  const mon = dateKey(mondayOf(today)), t = dateKey(today);
  return done(workouts).filter(w => w.day >= mon && w.day < t).length;
}

/** Pick today's session for this sport. */
export function chooseTemplate(profile, workouts, now = new Date()) {
  const sportKey = profile.sport, sport = SPORTS[sportKey];
  const ready = readiness(sportKey, workouts, now);
  const sw = done(workouts).filter(w => w.sport === sportKey).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const split = sport.splits[profile.days_per_week] || sport.splits[4];
  const counts = split.reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {});
  const avg = keys => Math.round(keys.reduce((s, a) => s + (ready[a] ?? 100), 0) / keys.length);

  let best = null;
  const injured = profile.goal === 'injury';
  for (const key of Object.keys(counts)) {
    if (injured && HARD.has(key)) continue;   // no hard sessions while recovering from injury
    const tpl = sport.templates[key];
    const prim = avg(tpl.primary);
    const last = sw.find(w => w.template === key);
    const since = last ? (now - new Date(last.created_at)) / HOUR : 999;
    const lastHardRecent = sw[0] && HARD.has(sw[0].template) && (now - new Date(sw[0].created_at)) / HOUR < 40;
    const score = prim + Math.min(since, 168) / 168 * 20 + counts[key] / split.length * 10
      - (sw[0]?.template === key ? 25 : 0) - (lastHardRecent && HARD.has(key) ? 40 : 0)
      + (!sw.length && key === split[0] ? 30 : 0) - (!sw.length && HARD.has(key) ? 30 : 0);   // first time in this sport: start with the base session
    if (!best || score > best.score) best = { key, tpl, prim, score };
  }

  const consec = consecutiveDaysBefore(workouts, now);
  if (!best || best.prim < 55 || consec >= 4) {
    if (!best) return { key: 'recovery', tpl: sport.templates.recovery, prim: 100, ready, why: 'Gentle session while you recover from injury.' };
    const why = consec >= 4 ? `You've trained ${consec} days in a row.` : `Everything ${best.tpl.title.toLowerCase()} would hit is still recovering.`;
    return { key: 'recovery', tpl: sport.templates.recovery, prim: 100, ready, why };
  }
  const restedAreas = best.tpl.primary.map(a => AREA_NAMES[a]);
  const tired = sport.areas.filter(a => ready[a] < 60 && !best.tpl.primary.includes(a)).map(a => AREA_NAMES[a].toLowerCase());
  let why = `${listWords(restedAreas)} ${are(restedAreas)} ${best.prim >= 85 ? 'fully rested' : 'about ' + best.prim + '% recovered'}.`;
  if (tired.length) why += ` ${listWords(tired).replace(/^./, c => c.toUpperCase())} ${are(tired)} still recovering, so today keeps ${tired.length > 1 || /s$/.test(tired[0]) ? 'them' : 'it'} light.`;
  if (HARD.has(sw[0]?.template) && !HARD.has(best.key)) why += ' Easy today because your last session was a hard one.';
  if (!sw.length) why = `Your first session. We'll start moderate and learn from how it goes.`;
  if (injured) why += ' Kept gentle while you recover: stay pain-free and follow your physio\'s advice.';
  return { key: best.key, tpl: best.tpl, prim: best.prim, ready, why };
}

/** How many minutes are actually useful today, with reasons. */
export function recommendMinutes(profile, workouts, choice, now = new Date()) {
  const { tpl, ready, prim } = choice;
  if (tpl.recovery) return { rec: tpl.maxUseful, reasons: ['Today is about recovering, not adding load.'] };
  const sport = SPORTS[profile.sport];
  let rec = tpl.maxUseful; const reasons = [];
  const consec = consecutiveDaysBefore(workouts, now);
  if (consec >= 2) { rec -= 10; reasons.push(`You've trained ${consec} days in a row.`); }
  const tired = sport.areas.filter(a => ready[a] < 60 && !tpl.primary.includes(a));
  if (tired.length) {
    rec -= 5;
    const t = tired.map(a => `${AREA_NAMES[a].toLowerCase()} (${ready[a]}%)`);
    reasons.push(`Your ${listWords(t)} ${are(t)} still recovering.`);
  }
  if (prim < 75) { rec -= 10; reasons.push(`Today's main muscles are only ${prim}% recovered.`); }
  if (profile.goal === 'injury') { rec = Math.min(rec, Math.round(tpl.maxUseful * 0.75)); reasons.push('While recovering from injury, shorter and gentler sessions heal better.'); }
  const wk = doneThisWeek(workouts, now);
  if (wk >= profile.days_per_week) { rec = Math.min(rec, 40); reasons.push(`You've already done your ${profile.days_per_week} sessions this week, so this one's a bonus.`); }
  else if (wk >= 2) reasons.push(`You've already trained ${wk} times this week.`);
  return { rec: Math.max(20, round5(rec)), reasons };
}

export function adviceText(rec, reasons) {
  const tail = `After about ${rec} minutes, extra work mostly adds fatigue that cuts into your next session.`;
  return (reasons.length ? reasons.join(' ') + ' ' : '') + tail;
}

// Workouts saved before these exercises got their own ids still say "curl" or "sq".
const OLD_SHARED_IDS = { 'Leg curl': 'legcurl', 'Barbell curl': 'bbcurl', 'Jump squats': 'jumpsq' };
const exKey = x => OLD_SHARED_IDS[x.name] || x.id;

function lastPerformance(workouts, sportKey, exId) {
  const ws = done(workouts).filter(w => w.sport === sportKey).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  for (const w of ws) {
    const e = (w.exercises || []).find(x => exKey(x) === exId && x.kind === 'lift');
    if (e && e.log && e.log.length) return { e, rpe: w.rpe };
  }
  return null;
}

// Exercises to leave out per injured area (matched on exercise name).
const INJ = {
  shoulder: /bench|overhead|incline|dip|fly|lateral|pike|handstand|push-up|pull-up|chin|hanging|pushup/i,
  elbow: /(dumbbell|barbell|hammer|towel) curl|pushdown|triceps|dip|diamond|chin|pull-up|push-up/i,
  back: /deadlift|barbell row|back squat|shrug|nordic|good morning|ab wheel/i,
  knee: /squat|lunge|leg press|jump|nordic|leg curl|split/i,
  ankle: /calf|jump|lunge/i,
  hip: /squat|lunge|deadlift|bridge|leg raise|knee raise|split/i
};

/** False when an exercise loads an area the user has marked as injured. */
export const injurySafe = (name, profile) => !(profile?.goal === 'injury' && (profile.injury_areas || []).some(a => INJ[a]?.test(name)));

/** Adapt a template's blocks to the user's goal. */
export function goalBlocks(tpl, profile) {
  let blocks = tpl.blocks.map(b => ({ ...b }));
  const g = profile && profile.goal;
  if (!g || tpl.recovery) return blocks;
  const heavy = blocks.filter(b => b.kind === 'lift' && !b.bw && /^\d+$/.test(b.reps));
  if (g === 'strength') heavy.slice(0, 2).forEach((b, i) => { b.reps = '4–6'; b.rest = 'rest 2–3 min'; if (i === 0) { b.sets++; b.min += 3; } });
  if (g === 'muscle') heavy.forEach(b => { if (+b.reps < 8) b.reps = '8–10'; });
  if (g === 'bulk') heavy.forEach((b, i) => { if (+b.reps < 6) b.reps = '6–8'; else if (+b.reps <= 8) b.reps = '6–10'; if (i < 2) { b.sets++; b.min += 3; } });
  if (g === 'cut') {   // keep the heavy work heavy, trim accessory volume (recovery is lower in a deficit)
    heavy.slice(0, 2).forEach(b => { b.rest = 'keep the weight heavy'; });
    blocks.filter(b => b.kind === 'lift' && !heavy.slice(0, 2).includes(b)).forEach(b => { b.sets = Math.max(2, b.sets - 1); b.min = Math.max(4, b.min - 2); });
  }
  if (g === 'lose' && blocks.some(b => b.kind === 'lift')) blocks.push({ kind: 'time', id: 'fin', name: 'Finisher: bike or rower, 30 s hard / 30 s easy', min: 8, reserve: true });
  if (g === 'injury') {
    const areas = profile.injury_areas || [];
    blocks = blocks.filter(b => b.kind !== 'lift' || !areas.some(a => INJ[a] && INJ[a].test(b.name)));
    blocks.forEach(b => { if (b.kind === 'lift') { b.sets = Math.max(2, b.sets - 1); b.min = Math.max(4, Math.round(b.min * 0.8)); b.gentle = true; } });
  }
  return blocks;
}

const kgFmt = kg => `${kg} kg`;

/** Build the concrete session for a time budget. */
export function buildSession(sportKey, tpl, minutes, workouts, profile = null, fmtW = kgFmt) {
  const blocks = goalBlocks(tpl, profile);
  const isTimeOnly = blocks.every(b => b.kind === 'time');
  const out = [];

  if (isTimeOnly) {
    const fixed = blocks.filter(b => !b.flex).reduce((s, b) => s + b.min, 0);
    const scale = minutes < fixed + 10 ? Math.max(0.4, (minutes * 0.45) / fixed) : 1;
    const fixedScaled = blocks.filter(b => !b.flex).map(b => Math.max(3, Math.round(b.min * scale)));
    const flexMin = Math.max(5, minutes - fixedScaled.reduce((s, v) => s + v, 0));
    let i = 0;
    for (const b of blocks) {
      const min = b.flex ? flexMin : fixedScaled[i++];
      out.push({ id: b.id, kind: 'time', name: b.name, min, desc: b.flex ? describeMain(b.main, min) : '' });
    }
  } else {
    let total = 0;
    const reserved = blocks.filter(b => b.reserve);
    const resMin = reserved.reduce((s, b) => s + b.min, 0);
    if (resMin && minutes - resMin >= 20) minutes -= resMin; else reserved.length = 0;
    for (const b of blocks) {
      if (b.reserve) continue;
      if (b.kind === 'time') { if (total + b.min <= minutes || !out.length) { out.push({ id: b.id, kind: 'time', name: b.name, min: b.min, desc: '' }); total += b.min; } continue; }
      if (total + b.min > minutes && out.some(x => x.kind === 'lift')) continue;
      out.push({ id: b.id, kind: 'lift', name: b.name, sets: b.sets, reps: b.reps, min: b.min, step: b.step, bw: b.bw, rest: b.rest, gentle: b.gentle });
      total += b.min;
    }
    // More time than the template needs: add sets to the first lifts, max +2 each (never while injured).
    const lifts = out.filter(x => x.kind === 'lift');
    let guard = 0;
    while (total < minutes - 3 && guard < lifts.length * 2 && !(profile && (profile.goal === 'injury' || profile.goal === 'cut'))) {
      const l = lifts[guard % lifts.length];
      const per = Math.ceil(l.min / l.sets);
      if (total + per > minutes) break;
      l.sets++; l.min += per; total += per; guard++;
    }
    for (const l of lifts) {
      const last = lastPerformance(workouts, sportKey, l.id);
      if (!last) { l.w = null; l.hint = l.bw ? 'First time: leave 1–2 reps in the tank' : 'First time: pick a weight you could do 2 more reps with'; continue; }
      if (l.bw) {
        const reps = last.e.log.filter(s => s.done).map(s => s.r).filter(Boolean);
        l.w = null; l.hint = reps.length ? `Last: ${reps.join(', ')} reps → beat one set` : 'Last time logged';
        continue;
      }
      const ws = last.e.log.map(s => +s.w).filter(v => v > 0);
      if (!ws.length) { l.w = null; l.hint = 'Last time logged without weight'; continue; }
      const lastW = Math.max(...ws);
      const allDone = last.e.log.length >= l.sets - 1 && last.e.log.every(s => s.done);
      const next = allDone && (last.rpe == null || last.rpe <= 8) && !l.gentle ? +(lastW + l.step).toFixed(2) : lastW;
      l.w = next;
      l.hint = next > lastW ? `Last: ${fmtW(lastW)} → try <b>${fmtW(next)}</b>` : `Last: ${fmtW(lastW)} → stay at ${fmtW(lastW)}`;
    }
    for (const b of reserved) out.push({ id: b.id, kind: 'time', name: b.name, min: b.min, desc: '' });
    for (const l of lifts) {
      if (l.gentle) l.hint = 'Light, pain-free range · stop at effort 6' + (l.hint && /Last/.test(l.hint) ? ` · ${l.hint.replace(/ → try.*$/, '').replace(/<\/?b>/g, '')}` : '');
      if (l.rest) l.hint = (l.hint ? l.hint + ' · ' : '') + l.rest;
    }
  }
  return { items: out, minutes: out.reduce((s, x) => s + x.min, 0) };
}

/** Load a finished session puts on each area, scaled by time and effort. */
export function sessionLoad(tpl, actualMin, rpe) {
  const f = clamp(actualMin / tpl.maxUseful, 0.4, 1.5) * clamp((rpe || 7) / 7, 0.6, 1.3);
  return Object.fromEntries(Object.entries(tpl.load).map(([a, v]) => [a, Math.round(v * f)]));
}

/** Seven days Monday–Sunday with what happened / what's planned. */
export function weekPlan(profile, workouts, todayChoice, now = new Date()) {
  const sport = SPORTS[profile.sport];
  const mon = mondayOf(now), today = dateKey(now);
  const byDay = {};
  for (const w of workouts) (byDay[w.day] ||= []).push(w);
  const split = sport.splits[profile.days_per_week] || sport.splits[4];
  const days = [];
  let doneCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), k = dateKey(d), ws = byDay[k] || [];
    const dn = ws.find(w => w.status === 'done'), mv = ws.find(w => w.status !== 'done');
    let label = 'Rest', cls = 'rest';
    if (dn) { label = dn.title; cls = 'done'; doneCount++; }
    else if (mv) { label = mv.status === 'moved' ? 'Moved' : 'Skipped'; cls = 'rest x'; }
    else if (k === today) { label = todayChoice.tpl.title; cls = 'today'; }
    days.push({ date: d, key: k, label, cls, future: k > today });
  }
  const todayPlanned = days.find(d => d.key === today)?.cls === 'today' && !todayChoice.tpl.recovery;
  let remaining = profile.days_per_week - doneCount - (todayPlanned ? 1 : 0);
  const fut = days.filter(d => d.future);
  if (remaining > 0 && fut.length) {
    const pick = [];
    if (remaining >= fut.length) pick.push(...fut.map((_, i) => i));
    else for (let i = 0; i < remaining; i++) pick.push(Math.min(fut.length - 1, Math.round((i + 1) * fut.length / (remaining + 1)) - (fut.length > remaining * 2 ? 0 : 1)));
    // If today is already trained, todayChoice is the *next* session, so it should fill the first future slot.
    const todayDone = days.find(d => d.key === today)?.cls === 'done';
    let rot = Math.max(0, split.indexOf(todayChoice.key)) - (todayDone ? 1 : 0);
    if (rot < 0) rot += split.length;
    for (const i of [...new Set(pick)].sort((a, b) => a - b)) {
      rot = (rot + 1) % split.length;
      fut[i].label = sport.templates[split[rot]].title; fut[i].cls = 'planned';
    }
  }
  return { days, doneCount, target: profile.days_per_week };
}

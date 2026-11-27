// Represted custom plans: the user's own weekly program.
// Pure functions — no network, no DOM — so they are easy to test.
//
// plan = { days: { "1": { name, items: [{ name, sets, reps, w, bw, areas }] }, ... } }
// Keys are weekdays, 1 = Monday … 7 = Sunday. A missing key is a rest day.
import { SPORTS } from './sports.js';
import { SWAP_LIBRARY, areasFor } from './swaps.js';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const DAY_NAMES = ['Chest day', 'Back + rear delts', 'Legs', 'Shoulders', 'Arms', 'Push', 'Pull', 'Upper body', 'Lower body', 'Full body'];
export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'core'];

const dateKey = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };
export const weekday = d => ((new Date(d).getDay() + 6) % 7) + 1;

/* ---------- exercise library: the app's own exercises plus every swap option ---------- */
const lib = new Map();
for (const o of SWAP_LIBRARY) if (!lib.has(o.name.toLowerCase())) lib.set(o.name.toLowerCase(), { name: o.name, reps: o.reps, bw: o.bw, areas: o.areas, gear: o.gear });
for (const s of Object.values(SPORTS)) for (const t of Object.values(s.templates)) for (const b of t.blocks || []) {
  if (b.kind !== 'lift' || lib.has(b.name.toLowerCase())) continue;
  const areas = areasFor(b.name);
  lib.set(b.name.toLowerCase(), { name: b.name, reps: String(b.reps), bw: !!b.bw, areas: areas.length ? areas : (t.primary || []).filter(a => MUSCLES.includes(a)), gear: b.bw ? 'Bodyweight' : '' });
}
export const LIBRARY = [...lib.values()].sort((a, b) => a.name.localeCompare(b.name));

/** Library matches for what the user has typed: names starting with it first, then any word match. */
export function searchLibrary(q, limit = 6) {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const words = s.split(/\s+/);
  const hits = LIBRARY.filter(e => { const n = e.name.toLowerCase(); return words.every(w => n.includes(w)); });
  const rank = e => { const n = e.name.toLowerCase(); return n === s ? 0 : n.startsWith(s) ? 1 : n.split(/\s+/).some(w => w.startsWith(words[0])) ? 2 : 3; };
  return hits.sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, limit);
}
export const libraryEntry = name => lib.get(String(name).trim().toLowerCase()) || null;

/** Muscles for an exercise name: the library's, else guessed from the words, else []. */
export function guessAreas(name) {
  const e = libraryEntry(name);
  if (e) return e.areas.filter(a => MUSCLES.includes(a));
  return areasFor(name).filter(a => MUSCLES.includes(a));
}

/* ---------- the plan ---------- */
export const trainingDays = plan => Object.keys(plan?.days || {}).map(Number).filter(k => k >= 1 && k <= 7 && plan.days[k]?.items?.length).sort((a, b) => a - b);
export const hasPlan = profile => profile?.plan_mode === 'custom' && trainingDays(profile.custom_plan).length > 0;

/** Problems that stop a plan from being saved, as plain sentences. */
export function planErrors(plan) {
  const keys = Object.keys(plan?.days || {}).map(Number).sort((a, b) => a - b);
  if (!keys.length) return ['Pick at least one training day.'];
  const out = [];
  for (const k of keys) {
    const d = plan.days[k], label = WEEKDAY_LONG[k - 1];
    if (!d.name?.trim()) out.push(`${label} needs a name, like "Chest day".`);
    if (!d.items?.length) out.push(`${label} has no exercises yet.`);
    for (const it of d.items || []) if (!it.areas?.length) out.push(`Pick the muscles "${it.name}" works (${label}).`);
  }
  return out;
}

/**
 * Walk the calendar day by day and work out which of the user's workouts falls on each date.
 * "Do it tomorrow" (status moved) pushes that day's workout, and everything after it, back one day;
 * the next rest day soaks the shift up. "Skip it" (status skipped) drops just that day's workout.
 * Returns a Map dateKey → { work, from, status } where work is { key, name, items } or null (rest).
 */
export function simulate(plan, workouts, from, to) {
  const byDay = {};
  for (const w of workouts || []) (byDay[w.day] ||= []).push(w);
  const out = new Map();
  let carry = [];
  for (let d = new Date(from); dateKey(d) <= dateKey(to); d = addDays(d, 1)) {
    const k = dateKey(d), wd = weekday(d), day = plan?.days?.[wd];
    const sched = day?.items?.length ? { key: wd, name: day.name, items: day.items } : null;
    let work;
    if (carry.length) { work = carry.shift(); if (sched) carry.push(sched); }
    else work = sched;
    const rows = byDay[k] || [];
    const done = rows.find(r => r.status === 'done'), moved = rows.find(r => r.status === 'moved'), skipped = rows.find(r => r.status === 'skipped');
    let status = work ? 'planned' : 'rest';
    if (done) status = 'done';
    else if (moved) { status = 'moved'; if (work) carry.unshift(work); }
    else if (skipped) status = 'skipped';
    if (carry.length > 7) carry = carry.slice(0, 7);   // never let a long break snowball
    out.set(k, { work, status, shifted: !!work && work.key !== wd, behind: carry.length, done, row: moved || skipped });
  }
  return out;
}

/** Today's workout from the plan, or null on a rest day. Starts two weeks back so a carried workout crosses the weekend. */
export function planToday(plan, workouts, now = new Date()) {
  const start = addDays(mondayOf(now), -14);
  return simulate(plan, workouts, start, now).get(dateKey(now));
}

/** Monday to Sunday of this week, shaped like planner.weekPlan's days. */
export function weekCustom(plan, workouts, now = new Date()) {
  const mon = mondayOf(now), sun = addDays(mon, 6), today = dateKey(now);
  const pastOnly = (workouts || []).filter(w => w.day <= today);
  const sim = simulate(plan, pastOnly, addDays(mon, -14), sun);
  const days = [];
  let doneCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), k = dateKey(d), s = sim.get(k);
    let label = 'Rest', cls = 'rest';
    if (s.status === 'done') { label = s.done.title; cls = 'done'; doneCount++; }
    else if (s.status === 'moved') { label = 'Moved'; cls = 'rest x'; }
    else if (s.status === 'skipped') { label = 'Skipped'; cls = 'rest x'; }
    else if (s.work) { label = s.work.name; cls = k === today ? 'today' : k < today ? 'rest x' : 'planned'; if (k < today) label = 'Missed'; }
    else if (k === today) { cls = 'rest'; }
    days.push({ date: d, key: k, label, cls, future: k > today });
  }
  return { days, doneCount, target: trainingDays(plan).length };
}

/**
 * Muscle load from the sets actually ticked. The first muscle of each exercise takes the most;
 * the rest share a smaller amount. Scaled by effort, like the app's own sessions.
 */
export function customLoad(items, rpe) {
  const load = {};
  for (const it of items || []) {
    const sets = (it.log || []).filter(s => s.done).length;
    if (!sets) continue;
    const areas = it.areas?.length ? it.areas : areasFor(it.name);
    areas.forEach((a, i) => { load[a] = (load[a] || 0) + sets * (i === 0 ? 7 : 4); });
  }
  const f = Math.min(1.3, Math.max(0.6, (rpe || 7) / 7));
  for (const a of Object.keys(load)) load[a] = Math.min(100, Math.round(load[a] * f));
  return load;
}

/** Suggested weekdays for n training days: spread out, Monday first. */
export function suggestDays(n) {
  const P = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 7] };
  return P[Math.min(7, Math.max(1, n || 3))];
}

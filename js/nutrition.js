// Represted energy model: daily targets, calories burned, and free-text activity parsing.
// Pure functions, no DOM or network.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (n, s = 1) => Math.round(n / s) * s;

export const GOALS = {
  bulk:     { name: 'Bulk',                desc: 'Gain size and mass: ~15% surplus, more sets, 6–10 reps',   kcal: 1.15, protein: 1.8, phase: 'Bulking' },
  cut:      { name: 'Cut',                 desc: 'Strip fat after a bulk: ~25% under, high protein, keep lifting heavy', kcal: 0.75, protein: 2.2, phase: 'Cutting' },
  lose:     { name: 'Lose fat',            desc: 'Steady deficit, keep your strength, extra conditioning',   kcal: 0.80, protein: 2.0, phase: 'Losing fat' },
  muscle:   { name: 'Build muscle (lean)', desc: 'Small surplus, 8–12 reps, minimal fat gain',               kcal: 1.10, protein: 1.8, phase: 'Lean gaining' },
  strength: { name: 'Get stronger',        desc: 'Heavier main lifts in 4–6 reps, longer rest',              kcal: 1.00, protein: 1.8 },
  fitness:  { name: 'Fitness & health',    desc: 'Balanced plan; endurance for running, cycling, swimming',  kcal: 1.00, protein: 1.4 },
  injury:   { name: 'Recover from injury', desc: 'Gentle, pain-free sessions that skip the injured area',     kcal: 1.00, protein: 1.6 }
};
export const goalPct = g => Math.round(((GOALS[g]?.kcal || 1) - 1) * 100);
/** "Cutting · week 3" */
export function phaseLabel(p) {
  const g = GOALS[p?.goal]; if (!g) return '';
  const name = g.phase || g.name;
  if (!p.goal_since) return name;
  const wk = Math.floor((Date.now() - new Date(p.goal_since + 'T00:00:00')) / (7 * 864e5)) + 1;
  return `${name} · week ${Math.max(1, wk)}`;
}
export const INJURY_AREAS = { shoulder: 'Shoulder', elbow: 'Elbow / wrist', back: 'Back', knee: 'Knee', ankle: 'Ankle', hip: 'Hip' };
export const LIFESTYLE = { desk: { name: 'Mostly sitting', f: 1.2 }, feet: { name: 'On my feet', f: 1.35 }, physical: { name: 'Physical work', f: 1.5 } };

export const ageOf = p => p.birth_year ? new Date().getFullYear() - p.birth_year : null;
export const hasBody = p => !!(p && p.sex && p.birth_year && p.height_cm && p.weight_kg && p.goal);

/** Daily base targets (before calories burned in training are added). */
export function targets(p) {
  if (!hasBody(p)) return null;
  const age = ageOf(p), w = +p.weight_kg, h = +p.height_cm;
  const s = p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78;
  const bmr = 10 * w + 6.25 * h - 5 * age + s;                     // Mifflin–St Jeor
  const maint = bmr * (LIFESTYLE[p.lifestyle]?.f || 1.2);
  const g = GOALS[p.goal] || GOALS.fitness;
  const teen = age < 18;
  let kcal = maint * (teen && g.kcal < 1 ? 1 : g.kcal);
  kcal = Math.max(kcal, bmr * 0.9, p.sex === 'male' ? 1500 : 1200);  // never far below resting needs
  kcal = round(kcal, 10);
  const protein = round(w * g.protein);
  const fat = round(Math.max(w * 0.7, kcal * 0.25 / 9));
  const carbs = Math.max(0, round((kcal - protein * 4 - fat * 9) / 4));
  return { kcal, protein, carbs, fat, bmr: round(bmr, 10), maint: round(maint, 10), teen };
}

/** Targets for a specific day: extra burned calories are added, mostly as carbs. */
export function dayTargets(base, burned) {
  if (!base) return null;
  const b = Math.round(burned || 0);
  return { ...base, kcal: base.kcal + b, carbs: base.carbs + Math.round(b * 0.75 / 4), protein: base.protein, fat: base.fat + Math.round(b * 0.25 / 9), burned: b };
}

/* ---------- calories burned ---------- */
// MET values from the Compendium of Physical Activities. Net calories = (MET − 1) × kg × hours,
// i.e. only what the activity adds on top of a normal day (the base target already covers resting).
const TPL_MET = {
  gym: 5.0, cal: 5.0,
  easy: 8.3, tempo: 10.5, intervals: 10.8, long: 9.0, recovery: 4.5,
  endurance: 6.8, technique: 5.8, speed: 9.8
};
const SPORT_MET = { gym: 5.0, cal: 5.0, run: 8.5, bike: 7.0, swim: 7.0 };
export function workoutKcal(w, kg) {
  if (!w || w.status !== 'done' || !w.actual_min) return 0;
  let met = (w.sport === 'gym' || w.sport === 'cal') ? TPL_MET[w.sport] : (TPL_MET[w.template] || SPORT_MET[w.sport] || 6);
  if (w.template === 'recovery') met = TPL_MET.recovery;
  const eff = clamp((w.rpe || 7) / 7, 0.8, 1.2);
  return Math.round((met * eff - 1) * (kg || 75) * w.actual_min / 60);
}

// Body-area load profiles (per hour at moderate effort) so extra activities count toward recovery.
const PROFILES = {
  run:    { quads: 35, hamstrings: 35, calves: 45, hips: 30, glutes: 25, cardio: 50 },
  walk:   { calves: 12, quads: 10, hips: 8, cardio: 12 },
  hike:   { quads: 30, calves: 30, glutes: 25, hips: 20, hamstrings: 15, cardio: 30 },
  ride:   { quads: 35, glutes: 30, hamstrings: 20, lowerback: 15, cardio: 45 },
  swim:   { shoulders: 45, back: 40, chest: 20, core: 25, cardio: 50 },
  climb:  { back: 55, biceps: 60, shoulders: 40, core: 30, triceps: 15, chest: 10, cardio: 20 },
  board:  { quads: 40, glutes: 30, back: 35, biceps: 25, core: 40, shoulders: 20, hips: 20, cardio: 30 },
  snow:   { quads: 45, glutes: 35, hamstrings: 20, core: 30, hips: 20, cardio: 30 },
  paddle: { shoulders: 40, back: 40, biceps: 25, core: 35, cardio: 35 },
  field:  { quads: 45, hamstrings: 45, calves: 40, hips: 35, glutes: 30, cardio: 60 },
  court:  { quads: 35, calves: 40, hips: 30, shoulders: 25, cardio: 50 },
  racket: { shoulders: 35, calves: 30, quads: 25, core: 20, cardio: 45 },
  combat: { shoulders: 40, core: 35, back: 25, quads: 25, chest: 20, cardio: 55 },
  lift:   { chest: 40, back: 40, shoulders: 35, quads: 40, hamstrings: 30, glutes: 30, biceps: 25, triceps: 25, core: 25 },
  circuit:{ quads: 40, glutes: 30, shoulders: 30, chest: 25, core: 35, cardio: 55 },
  row:    { back: 45, quads: 35, hamstrings: 25, biceps: 25, lowerback: 25, cardio: 50 },
  mind:   { core: 10, hips: 5 },
  dance:  { calves: 25, quads: 20, hips: 20, cardio: 35 },
  skate:  { quads: 35, glutes: 30, hips: 25, calves: 20, cardio: 40 }
};

// [key, label, MET (moderate), profile, aliases, km→minutes]
const ACTS = [
  ['run', 'Running', 9.8, 'run', 'run|ran|running|jog|jogged|jogging|5k|10k|parkrun', 6],
  ['walk', 'Walking', 3.5, 'walk', 'walk|walked|walking|stroll', 12],
  ['hike', 'Hiking', 6.0, 'hike', 'hike|hiked|hiking|trek|trekking'],
  ['ride', 'Cycling', 7.5, 'ride', 'bike|biked|biking|cycle|cycled|cycling|ride|rode|spin class|spinning|peloton', 2.5],
  ['mtb', 'Mountain biking', 8.5, 'ride', 'mountain bike|mountain biking|mtb'],
  ['swim', 'Swimming', 6.0, 'swim', 'swim|swam|swimming|laps', 25],
  ['boulder', 'Bouldering', 5.8, 'climb', 'boulder|bouldering|bouldered'],
  ['climb', 'Rock climbing', 7.5, 'climb', 'climb|climbed|climbing|rock climbing|top rope|lead climbing'],
  ['wake', 'Wakeboarding', 6.0, 'board', 'wakeboard|wakeboarding|wake boarding|water ski|waterski|water skiing|kneeboard'],
  ['surf', 'Surfing', 3.5, 'board', 'surf|surfed|surfing'],
  ['kite', 'Kitesurfing', 6.0, 'board', 'kitesurf|kitesurfing|kiteboarding|windsurf|windsurfing'],
  ['sup', 'Paddleboarding', 6.0, 'paddle', 'paddleboard|paddleboarding|paddle board|sup'],
  ['kayak', 'Kayaking / canoe', 5.0, 'paddle', 'kayak|kayaking|canoe|canoeing'],
  ['ski', 'Skiing', 5.3, 'snow', 'ski|skied|skiing'],
  ['snowboard', 'Snowboarding', 5.3, 'snow', 'snowboard|snowboarding'],
  ['xc', 'Cross-country skiing', 9.0, 'snow', 'cross country ski|cross-country ski|nordic ski'],
  ['skate', 'Skating', 7.0, 'skate', 'skate|skating|rollerblade|rollerblading|ice skating|inline'],
  ['skateboard', 'Skateboarding', 5.0, 'skate', 'skateboard|skateboarding'],
  ['soccer', 'Football / soccer', 7.0, 'field', 'football|soccer|futsal'],
  ['rugby', 'Rugby', 8.3, 'field', 'rugby'],
  ['amfoot', 'American football', 8.0, 'field', 'american football|flag football'],
  ['hockey', 'Hockey', 8.0, 'field', 'hockey|ice hockey|field hockey'],
  ['basketball', 'Basketball', 6.5, 'court', 'basketball|hoops|bball'],
  ['volleyball', 'Volleyball', 4.0, 'court', 'volleyball|beach volleyball'],
  ['handball', 'Handball', 8.0, 'court', 'handball'],
  ['tennis', 'Tennis', 7.3, 'racket', 'tennis'],
  ['padel', 'Padel', 6.0, 'racket', 'padel'],
  ['squash', 'Squash', 7.3, 'racket', 'squash'],
  ['badminton', 'Badminton', 5.5, 'racket', 'badminton'],
  ['pingpong', 'Table tennis', 4.0, 'racket', 'table tennis|ping pong|pingpong'],
  ['golf', 'Golf (walking)', 4.8, 'walk', 'golf'],
  ['boxing', 'Boxing', 7.8, 'combat', 'boxing|boxed|sparring|kickboxing|muay thai'],
  ['martial', 'Martial arts', 7.0, 'combat', 'martial arts|karate|judo|bjj|jiu jitsu|jiu-jitsu|taekwondo|mma|wrestling'],
  ['weights', 'Weight training', 5.0, 'lift', 'weights|weight training|lifting|lifted|gym|strength training'],
  ['crossfit', 'CrossFit / HIIT', 8.0, 'circuit', 'crossfit|hiit|circuit|bootcamp|boot camp|f45'],
  ['rowing', 'Rowing', 7.0, 'row', 'row|rowed|rowing|erg|rower'],
  ['elliptical', 'Elliptical', 5.0, 'walk', 'elliptical|cross trainer|crosstrainer'],
  ['stairs', 'Stair climber', 8.8, 'hike', 'stairs|stairmaster|stair climber|stepmill'],
  ['rope', 'Jump rope', 11.0, 'court', 'jump rope|skipping|skip rope'],
  ['yoga', 'Yoga', 2.5, 'mind', 'yoga'],
  ['pilates', 'Pilates', 3.0, 'mind', 'pilates'],
  ['stretch', 'Stretching / mobility', 2.3, 'mind', 'stretch|stretching|mobility|foam roll'],
  ['dance', 'Dancing', 5.0, 'dance', 'dance|danced|dancing|zumba'],
  ['horse', 'Horse riding', 5.5, 'hike', 'horse riding|horseback|riding horses|equestrian'],
  ['garden', 'Yard work / moving', 4.0, 'walk', 'gardening|yard work|moving house|moving boxes|shoveling|shovelling'],
  ['other', 'Other activity', 5.0, 'walk', '']
].map(([key, name, met, prof, al, kmMin]) => ({ key, name, met, prof, kmMin, aliases: al ? al.split('|') : [] }));
export const ACTIVITIES = Object.fromEntries(ACTS.map(a => [a.key, a]));
export const ACTIVITY_LIST = ACTS;
export const EFFORT = { 1: { name: 'Easy', f: 0.75 }, 2: { name: 'Moderate', f: 1 }, 3: { name: 'Hard', f: 1.3 } };

export function activityKcal(key, minutes, effort, kg) {
  const a = ACTIVITIES[key] || ACTIVITIES.other;
  return Math.max(0, Math.round((a.met * EFFORT[effort || 2].f - 1) * (kg || 75) * minutes / 60));
}
export function activityLoad(key, minutes, effort) {
  const a = ACTIVITIES[key] || ACTIVITIES.other;
  const f = clamp(minutes / 60, 0.25, 2.5) * EFFORT[effort || 2].f;
  return Object.fromEntries(Object.entries(PROFILES[a.prof] || {}).map(([k, v]) => [k, Math.round(Math.min(95, v * f))]));
}

const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, couple: 2 };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Parse "bouldering for 2 hours, ran 5k and 30 min yoga" into activities. */
export function parseActivities(text) {
  const parts = String(text || '').toLowerCase().split(/\s*(?:,|;|\n|\+|\band then\b|\bthen\b|\band\b(?=\s+(?:\d|a\b|an\b|went|did|played|some)))\s*/).map(s => s.trim()).filter(Boolean);
  const out = [];
  for (const raw of parts) {
    let best = null;
    for (const a of ACTS) for (const al of a.aliases) {
      const re = new RegExp(`(^|[^a-z])${esc(al)}([^a-z]|$)`);
      if (re.test(raw) && (!best || al.length > best.al.length)) best = { a, al };
    }
    // duration
    let min = 0;
    const s = raw.replace(/(\d),(\d)/g, '$1.$2');
    const hm = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b(?:\s*(?:and\s*)?(\d+)\s*(?:m|min|mins|minutes)?\b)?/);
    if (hm) min = parseFloat(hm[1]) * 60 + (hm[2] ? +hm[2] : 0);
    else if (/\b(?:an?|one)\s+hour\b/.test(s)) min = 60;
    else if (/\bhalf\s+(?:an\s+)?hour\b/.test(s)) min = 30;
    else if (/\b(?:couple|two)\s+(?:of\s+)?hours\b/.test(s)) min = 120;
    const mm = !hm && s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
    if (mm) min = +mm[1];
    const clock = !hm && !mm && s.match(/\b(\d{1,2}):(\d{2})\b/);
    if (clock) min = +clock[1] * 60 + +clock[2];
    let km = 0;
    const kmM = s.match(/(\d+(?:\.\d+)?)\s*(?:k|km|kms|kilometers|kilometres)\b/) || (/\b5k\b/.test(s) && ['', '5']) || (/\b10k\b/.test(s) && ['', '10']);
    if (kmM) km = parseFloat(kmM[1]);
    const miM = s.match(/(\d+(?:\.\d+)?)\s*(?:mi|mile|miles)\b/);
    if (miM) km = parseFloat(miM[1]) * 1.609;
    if (!best && !min && !km) continue;
    const a = best ? best.a : ACTIVITIES.other;
    if (!min && km && a.kmMin) min = km * a.kmMin;
    let effort = 2;
    if (/\b(easy|light|chill|casual|gentle|relaxed|slow)\b/.test(s)) effort = 1;
    if (/\b(hard|intense|tough|fast|sprint|race|racing|brutal|heavy)\b/.test(s)) effort = 3;
    const label = best ? a.name : raw.replace(/\d+(\.\d+)?\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b/g, '').replace(/\b(for|i|did|went|some|of|about)\b/g, '').replace(/\s+/g, ' ').trim().replace(/^./, c => c.toUpperCase()).slice(0, 60) || 'Other activity';
    out.push({ key: a.key, name: label, minutes: Math.round(min) || 30, guessedTime: !min, effort, known: !!best });
  }
  return out;
}

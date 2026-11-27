// Sport definitions: body areas tracked, session templates, and which templates to rotate
// for a given number of training days per week.
// Lift block:  { id, name, sets, reps, min, step, bw }  (min = minutes incl. rest)
// Time block:  { id, name, min, flex, main }            (flex = absorbs remaining time)

const L = (id, name, sets, reps, min, step = 2.5, bw = false) => ({ kind: 'lift', id, name, sets, reps, min, step, bw });
const T = (id, name, min, opts = {}) => ({ kind: 'time', id, name, min, ...opts });

export const AREA_NAMES = {
  chest: 'Chest', shoulders: 'Shoulders', triceps: 'Triceps', back: 'Back', biceps: 'Biceps',
  quads: 'Quads', hamstrings: 'Hamstrings', glutes: 'Glutes', core: 'Core', calves: 'Calves',
  hips: 'Hips', lowerback: 'Lower back', cardio: 'Heart & lungs'
};

const gymRecovery = {
  title: 'Recovery & mobility', focus: 'Mobility · Core', primary: ['core'], maxUseful: 30, recovery: true,
  load: { core: 15 },
  blocks: [T('mob', 'Mobility flow: hips, T-spine, shoulders', 10), T('easy', 'Easy bike or brisk walk', 12, { flex: true, main: 'easy' }), T('core', 'Dead bugs, side planks, bird dogs', 8)]
};

export const SPORTS = {
  gym: {
    name: 'Gym / Strength', unit: 'kg',
    areas: ['chest', 'shoulders', 'triceps', 'back', 'biceps', 'quads', 'hamstrings', 'glutes', 'core'],
    splits: { 1: ['fullA'], 2: ['fullA', 'fullB'], 3: ['fullA', 'fullB'], 4: ['upper', 'lower'], 5: ['push', 'pull', 'legs'], 6: ['push', 'pull', 'legs'], 7: ['push', 'pull', 'legs'] },
    templates: {
      fullA: {
        title: 'Full body A', focus: 'Legs · Chest · Back', primary: ['quads', 'chest', 'back'], maxUseful: 65,
        load: { quads: 60, hamstrings: 40, glutes: 45, chest: 55, back: 55, shoulders: 30, triceps: 30, biceps: 25, core: 30 },
        blocks: [T('wu', 'Warm-up: bike + empty-bar sets', 6), L('squat', 'Back squat', 4, '6', 12), L('bench', 'Bench press', 4, '6', 12), L('row', 'Barbell row', 3, '8', 10),
          L('rdl', 'Romanian deadlift', 3, '8', 10), L('ohp', 'Overhead press', 3, '8', 9), L('curl', 'Dumbbell curl', 2, '12', 5, 1), L('plank', 'Plank', 3, '45 s', 5, 0, true)]
      },
      fullB: {
        title: 'Full body B', focus: 'Hinge · Shoulders · Pull', primary: ['hamstrings', 'back', 'shoulders'], maxUseful: 65,
        load: { hamstrings: 60, glutes: 55, lowerback: 0, back: 60, quads: 40, shoulders: 50, chest: 35, biceps: 40, triceps: 30, core: 35 },
        blocks: [T('wu', 'Warm-up: rower + hip hinges', 6), L('dl', 'Deadlift', 3, '5', 12, 5), L('ohp', 'Overhead press', 4, '6', 11), L('pullup', 'Pull-ups', 3, '6–8', 9, 1, true),
          L('splitsq', 'Bulgarian split squat', 3, '8 / leg', 10, 2), L('incdb', 'Incline dumbbell press', 3, '10', 9, 2), L('hlr', 'Hanging leg raise', 3, '10', 5, 1, true), L('face', 'Face pull', 2, '15', 4)]
      },
      upper: {
        title: 'Upper body', focus: 'Chest · Back · Shoulders', primary: ['chest', 'back', 'shoulders'], maxUseful: 65,
        load: { chest: 70, back: 70, shoulders: 60, triceps: 55, biceps: 55, core: 15 },
        blocks: [T('wu', 'Warm-up: band pull-aparts, push-ups', 6), L('bench', 'Bench press', 4, '6', 12), L('row', 'Barbell row', 4, '8', 11), L('ohp', 'Overhead press', 3, '8', 9),
          L('pulldown', 'Lat pulldown', 3, '10', 8), L('lat', 'Cable lateral raise', 3, '15', 7, 1.25), L('curl', 'Dumbbell curl', 3, '12', 6, 1), L('push', 'Rope pushdown', 3, '12', 6), L('fly', 'Cable fly', 3, '12', 7)]
      },
      lower: {
        title: 'Lower body', focus: 'Quads · Hamstrings · Glutes', primary: ['quads', 'hamstrings', 'glutes'], maxUseful: 65,
        load: { quads: 80, hamstrings: 70, glutes: 70, core: 35, back: 20 },
        blocks: [T('wu', 'Warm-up: bike + goblet squats', 6), L('squat', 'Back squat', 4, '6', 13), L('rdl', 'Romanian deadlift', 3, '8', 10), L('press', 'Leg press', 3, '10', 9, 5),
          L('legcurl', 'Leg curl', 3, '12', 7), L('lunge', 'Walking lunge', 2, '10 / leg', 7, 2), L('calf', 'Standing calf raise', 3, '12', 6, 5), L('abw', 'Ab wheel', 3, '10', 5, 1, true)]
      },
      push: {
        title: 'Push day', focus: 'Chest · Shoulders · Triceps', primary: ['chest', 'shoulders', 'triceps'], maxUseful: 60,
        load: { chest: 80, shoulders: 65, triceps: 65, core: 10 },
        blocks: [T('wu', 'Warm-up: band pull-aparts, push-ups', 6), L('bench', 'Bench press', 4, '6', 12), L('ohp', 'Overhead press', 3, '8', 10), L('incdb', 'Incline dumbbell press', 3, '10', 10, 2),
          L('lat', 'Cable lateral raise', 3, '15', 8, 1.25), L('push', 'Rope pushdown', 3, '12', 7), L('dips', 'Weighted dips', 3, '8', 7), L('fly', 'Cable fly', 3, '12', 8), L('ohe', 'Overhead triceps extension', 3, '12', 8)]
      },
      pull: {
        title: 'Pull day', focus: 'Back · Biceps', primary: ['back', 'biceps'], maxUseful: 60,
        load: { back: 80, biceps: 65, shoulders: 20, hamstrings: 15, core: 10 },
        blocks: [T('wu', 'Warm-up: rower + scap pulls', 6), L('row', 'Barbell row', 4, '8', 11), L('pullup', 'Pull-ups', 4, '6–8', 10, 1, true), L('pulldown', 'Lat pulldown', 3, '10', 8),
          L('csrow', 'Chest-supported row', 3, '10', 8, 2), L('face', 'Face pull', 3, '15', 6), L('bbcurl', 'Barbell curl', 3, '10', 7), L('hammer', 'Hammer curl', 3, '12', 6, 1), L('shrug', 'Dumbbell shrug', 2, '15', 5, 2)]
      },
      legs: {
        title: 'Leg day', focus: 'Quads · Hamstrings · Glutes', primary: ['quads', 'hamstrings', 'glutes'], maxUseful: 60,
        load: { quads: 85, hamstrings: 75, glutes: 75, core: 35, back: 20 },
        blocks: [T('wu', 'Warm-up: bike + goblet squats', 6), L('squat', 'Back squat', 4, '6', 13), L('rdl', 'Romanian deadlift', 3, '8', 10), L('press', 'Leg press', 3, '10', 9, 5),
          L('lunge', 'Walking lunge', 2, '10 / leg', 7, 2), L('legcurl', 'Leg curl', 3, '12', 7), L('calf', 'Standing calf raise', 3, '12', 6, 5), L('abw', 'Ab wheel', 3, '10', 5, 1, true)]
      },
      recovery: gymRecovery
    }
  },

  cal: {
    name: 'Calisthenics / Home', unit: 'reps',
    areas: ['chest', 'shoulders', 'triceps', 'back', 'biceps', 'quads', 'hamstrings', 'glutes', 'core'],
    splits: { 1: ['full'], 2: ['full', 'legscore'], 3: ['push', 'pull', 'legscore'], 4: ['push', 'pull', 'legscore', 'full'], 5: ['push', 'pull', 'legscore'], 6: ['push', 'pull', 'legscore'], 7: ['push', 'pull', 'legscore'] },
    templates: {
      full: {
        title: 'Full body', focus: 'Push · Pull · Legs', primary: ['chest', 'back', 'quads'], maxUseful: 50,
        load: { chest: 55, back: 55, quads: 50, glutes: 45, hamstrings: 30, shoulders: 40, triceps: 35, biceps: 35, core: 40 },
        blocks: [T('wu', 'Warm-up: jumping jacks, arm circles, squats', 5), L('pushup', 'Push-ups', 4, '10–15', 8, 1, true), L('row', 'Inverted rows (table or bar)', 4, '8–12', 8, 1, true),
          L('sq', 'Bodyweight squats', 4, '20', 7, 1, true), L('pike', 'Pike push-ups', 3, '8–10', 6, 1, true), L('glute', 'Single-leg glute bridge', 3, '12 / leg', 6, 1, true), L('hollow', 'Hollow hold', 3, '30 s', 5, 0, true)]
      },
      push: {
        title: 'Push skills', focus: 'Chest · Shoulders · Triceps', primary: ['chest', 'shoulders', 'triceps'], maxUseful: 50,
        load: { chest: 75, shoulders: 65, triceps: 65, core: 20 },
        blocks: [T('wu', 'Warm-up: wrist prep, scap push-ups', 5), L('pushup', 'Push-ups (or harder variation)', 4, '10–15', 8, 1, true), L('pike', 'Pike push-ups', 4, '8', 8, 1, true),
          L('dips', 'Dips (bars or chair)', 3, '8–12', 7, 1, true), L('diamond', 'Diamond push-ups', 3, 'max', 6, 1, true), L('hs', 'Wall handstand hold', 3, '30 s', 6, 0, true), L('plank', 'Plank shoulder taps', 3, '20', 5, 1, true)]
      },
      pull: {
        title: 'Pull skills', focus: 'Back · Biceps', primary: ['back', 'biceps'], maxUseful: 50,
        load: { back: 75, biceps: 65, shoulders: 20, core: 25 },
        blocks: [T('wu', 'Warm-up: dead hangs, scap pulls', 5), L('pullup', 'Pull-ups (band if needed)', 4, '5–8', 9, 1, true), L('row', 'Inverted rows', 4, '10', 8, 1, true),
          L('chin', 'Chin-ups', 3, 'max', 7, 1, true), L('arch', 'Arch hold', 3, '30 s', 5, 0, true), L('towel', 'Towel curls (door)', 3, '12', 6, 1, true), L('hlr', 'Hanging knee raise', 3, '12', 5, 1, true)]
      },
      legscore: {
        title: 'Legs & core', focus: 'Legs · Core', primary: ['quads', 'hamstrings', 'glutes', 'core'], maxUseful: 50,
        load: { quads: 75, hamstrings: 60, glutes: 70, core: 60, calves: 0 },
        blocks: [T('wu', 'Warm-up: leg swings, lunges', 5), L('bss', 'Bulgarian split squat', 4, '10 / leg', 10, 1, true), L('jumpsq', 'Jump squats', 3, '12', 6, 1, true),
          L('nordic', 'Nordic curl (assisted)', 3, '5', 6, 1, true), L('glute', 'Single-leg glute bridge', 3, '12 / leg', 6, 1, true), L('hollow', 'Hollow hold', 3, '30 s', 5, 0, true), L('side', 'Side plank', 3, '30 s / side', 6, 0, true)]
      },
      recovery: gymRecovery
    }
  },

  run: {
    name: 'Running', unit: 'min',
    areas: ['quads', 'hamstrings', 'calves', 'hips', 'cardio'],
    splits: { 1: ['easy'], 2: ['easy', 'long'], 3: ['easy', 'tempo', 'long'], 4: ['easy', 'intervals', 'tempo', 'long'], 5: ['easy', 'intervals', 'easy', 'tempo', 'long'], 6: ['easy', 'intervals', 'easy', 'tempo', 'long'], 7: ['easy', 'intervals', 'easy', 'tempo', 'long'] },
    templates: {
      easy: { title: 'Easy run', focus: 'Aerobic base', primary: ['cardio', 'calves'], maxUseful: 50, load: { quads: 25, hamstrings: 25, calves: 30, hips: 20, cardio: 35 },
        blocks: [T('wu', 'Walk + easy jog warm-up', 5), T('main', 'Easy run', 30, { flex: true, main: 'easy' }), T('strides', '4 × 20 s strides, walk back', 5), T('cd', 'Walk + calf and hip stretches', 5)] },
      tempo: { title: 'Tempo run', focus: 'Threshold pace', primary: ['cardio', 'quads', 'hamstrings'], maxUseful: 55, load: { quads: 45, hamstrings: 45, calves: 50, hips: 35, cardio: 65 },
        blocks: [T('wu', 'Easy jog + drills (A-skips, butt kicks)', 12), T('main', 'Tempo', 20, { flex: true, main: 'tempo' }), T('cd', 'Easy jog cool-down', 8)] },
      intervals: { title: 'Intervals', focus: 'Speed · VO₂max', primary: ['cardio', 'hamstrings', 'calves'], maxUseful: 50, load: { quads: 55, hamstrings: 55, calves: 60, hips: 40, cardio: 80 },
        blocks: [T('wu', 'Easy jog + drills + 3 strides', 12), T('main', 'Intervals', 20, { flex: true, main: 'intervals' }), T('cd', 'Easy jog cool-down', 8)] },
      long: { title: 'Long run', focus: 'Endurance', primary: ['cardio', 'quads', 'calves', 'hips'], maxUseful: 100, load: { quads: 65, hamstrings: 60, calves: 70, hips: 55, cardio: 75 },
        blocks: [T('wu', 'First 10 min very easy', 10), T('main', 'Long run', 60, { flex: true, main: 'long' }), T('cd', 'Walk + stretch', 5)] },
      recovery: { title: 'Recovery jog', focus: 'Loosen up', primary: ['cardio'], maxUseful: 30, recovery: true, load: { calves: 10, cardio: 10 },
        blocks: [T('main', 'Very easy jog or brisk walk', 20, { flex: true, main: 'easy' }), T('mob', 'Hip and calf mobility', 10)] }
    }
  },

  bike: {
    name: 'Cycling', unit: 'min',
    areas: ['quads', 'glutes', 'hamstrings', 'lowerback', 'cardio'],
    splits: { 1: ['endurance'], 2: ['endurance', 'long'], 3: ['endurance', 'intervals', 'long'], 4: ['endurance', 'intervals', 'tempo', 'long'], 5: ['endurance', 'intervals', 'endurance', 'tempo', 'long'], 6: ['endurance', 'intervals', 'endurance', 'tempo', 'long'], 7: ['endurance', 'intervals', 'endurance', 'tempo', 'long'] },
    templates: {
      endurance: { title: 'Endurance ride', focus: 'Aerobic base', primary: ['cardio', 'quads'], maxUseful: 75, load: { quads: 35, glutes: 30, hamstrings: 25, lowerback: 15, cardio: 40 },
        blocks: [T('wu', 'Easy spin, high cadence', 10), T('main', 'Steady ride', 45, { flex: true, main: 'easy' }), T('cd', 'Easy spin cool-down', 5)] },
      tempo: { title: 'Tempo ride', focus: 'Sustained power', primary: ['cardio', 'quads', 'glutes'], maxUseful: 75, load: { quads: 55, glutes: 50, hamstrings: 35, lowerback: 25, cardio: 65 },
        blocks: [T('wu', 'Progressive warm-up', 12), T('main', 'Tempo', 30, { flex: true, main: 'tempo' }), T('cd', 'Easy spin', 8)] },
      intervals: { title: 'Interval ride', focus: 'Power · VO₂max', primary: ['cardio', 'quads'], maxUseful: 60, load: { quads: 65, glutes: 55, hamstrings: 40, lowerback: 25, cardio: 85 },
        blocks: [T('wu', 'Warm-up with 3 × 1 min builds', 12), T('main', 'Intervals', 25, { flex: true, main: 'intervals' }), T('cd', 'Easy spin', 8)] },
      long: { title: 'Long ride', focus: 'Endurance', primary: ['cardio', 'quads', 'glutes'], maxUseful: 120, load: { quads: 65, glutes: 60, hamstrings: 45, lowerback: 40, cardio: 75 },
        blocks: [T('wu', 'Easy first 15 min', 15), T('main', 'Long steady ride', 80, { flex: true, main: 'long' }), T('cd', 'Spin down', 5)] },
      recovery: { title: 'Recovery spin', focus: 'Loosen up', primary: ['cardio'], maxUseful: 35, recovery: true, load: { quads: 10, cardio: 10 },
        blocks: [T('main', 'Very easy spin', 25, { flex: true, main: 'easy' }), T('mob', 'Hip flexor and back stretches', 8)] }
    }
  },

  swim: {
    name: 'Swimming', unit: 'min',
    areas: ['shoulders', 'back', 'chest', 'core', 'cardio'],
    splits: { 1: ['endurance'], 2: ['technique', 'endurance'], 3: ['technique', 'speed', 'endurance'], 4: ['technique', 'speed', 'endurance', 'technique'], 5: ['technique', 'speed', 'endurance'], 6: ['technique', 'speed', 'endurance'], 7: ['technique', 'speed', 'endurance'] },
    templates: {
      technique: { title: 'Technique swim', focus: 'Form · Efficiency', primary: ['shoulders', 'core'], maxUseful: 50, load: { shoulders: 35, back: 30, chest: 20, core: 30, cardio: 30 },
        blocks: [T('wu', '200 easy, mixed strokes', 6), T('drills', 'Drills: catch-up, fingertip drag, 6-kick switch', 12), T('main', 'Technique set', 20, { flex: true, main: 'tech' }), T('cd', '100 easy backstroke', 4)] },
      endurance: { title: 'Endurance swim', focus: 'Aerobic base', primary: ['cardio', 'shoulders', 'back'], maxUseful: 60, load: { shoulders: 55, back: 50, chest: 30, core: 35, cardio: 65 },
        blocks: [T('wu', '300 easy + 4 × 50 build', 8), T('main', 'Endurance', 35, { flex: true, main: 'swimEnd' }), T('cd', '200 easy', 5)] },
      speed: { title: 'Speed set', focus: 'Pace · Power', primary: ['cardio', 'shoulders'], maxUseful: 50, load: { shoulders: 65, back: 55, chest: 35, core: 40, cardio: 80 },
        blocks: [T('wu', '300 easy + drills', 8), T('main', 'Speed', 25, { flex: true, main: 'swimSpeed' }), T('cd', '200 easy', 5)] },
      recovery: { title: 'Easy swim', focus: 'Loosen up', primary: ['cardio'], maxUseful: 30, recovery: true, load: { shoulders: 10, cardio: 10 },
        blocks: [T('main', 'Easy continuous swim, any stroke', 20, { flex: true, main: 'easy' }), T('mob', 'Shoulder mobility on deck', 8)] }
    }
  }
};

// Human description of a flexible main block for a given number of minutes.
export function describeMain(kind, min) {
  const m = Math.max(5, Math.round(min));
  switch (kind) {
    case 'easy': return `${m} min easy, you can hold a conversation`;
    case 'tempo': return `${m} min comfortably hard: you could speak a few words, not sentences`;
    case 'intervals': { const r = Math.max(3, Math.floor(m / 4)); return `${r} × 2 min hard / 2 min easy`; }
    case 'long': return `${m} min steady and relaxed; walk breaks are fine`;
    case 'tech': { const r = Math.max(4, Math.floor(m / 2.5)); return `${r} × 100 focusing on long strokes, 15 s rest`; }
    case 'swimEnd': { const r = Math.max(3, Math.floor(m / 7)); return `${r} × 300 steady, 20 s rest`; }
    case 'swimSpeed': { const r = Math.max(6, Math.floor(m / 1.5)); return `${r} × 50 fast, 30 s rest`; }
    default: return `${m} min`;
  }
}

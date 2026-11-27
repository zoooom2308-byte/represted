// Stand-in exercises for when a machine is taken, and which muscles a typed exercise works.
// Groups are checked in order and the first match wins, so specific movements come before general ones.

const G = (name, gear, reps) => ({ name, gear, reps, bw: false, home: false });
const B = (name, reps, gear = 'Bodyweight') => ({ name, gear, reps, bw: true, home: true });

const GROUPS = [
  { match: /face pull|rear delt|reverse pec|pull-apart/i, areas: ['shoulders', 'back'], list: [
    G('Face pull', 'Cable', '15'), G('Dumbbell rear delt fly', 'Dumbbells', '15'), G('Reverse pec deck', 'Machine', '15'), B('Band pull-apart', '20', 'Band')] },
  { match: /\bfly\b|\bflye\b|pec deck/i, areas: ['chest'], list: [
    G('Cable fly', 'Cable', '12'), G('Dumbbell fly', 'Dumbbells', '12'), G('Pec deck', 'Machine', '12'), B('Push-ups', '12–15')] },
  { match: /pushdown|triceps?|skull|diamond|\bdips?\b/i, areas: ['triceps'], list: [
    G('Rope pushdown', 'Cable', '12'), G('Bar pushdown', 'Cable', '12'), G('Overhead triceps extension', 'Dumbbell', '12'), G('Dumbbell skull crusher', 'Dumbbells', '12'),
    G('Weighted dips', 'Dip station', '8'), B('Bench dips', '12–15', 'Bench or chair'), B('Diamond push-ups', '10–12'), B('Close-grip push-ups', '12')] },
  { match: /lateral raise/i, areas: ['shoulders'], list: [
    G('Dumbbell lateral raise', 'Dumbbells', '15'), G('Cable lateral raise', 'Cable', '15'), G('Machine lateral raise', 'Machine', '15')] },
  { match: /overhead press|shoulder press|arnold|military|pike|handstand|shoulder taps/i, areas: ['shoulders', 'triceps'], list: [
    G('Seated dumbbell press', 'Dumbbells', '10'), G('Overhead press', 'Barbell', '8'), G('Machine shoulder press', 'Machine', '10'), G('Arnold press', 'Dumbbells', '10'),
    B('Pike push-ups', '8–10'), B('Feet-elevated pike push-ups', '6–8'), B('Plank shoulder taps', '20')] },
  { match: /bench press|chest press|incline|push-?ups?|press-?ups?/i, areas: ['chest', 'triceps', 'shoulders'], list: [
    G('Dumbbell bench press', 'Dumbbells', '10'), G('Machine chest press', 'Machine', '10'), G('Bench press', 'Barbell', '8'), G('Incline dumbbell press', 'Dumbbells', '10'),
    G('Smith machine bench press', 'Smith machine', '8'), B('Push-ups', '12–15'), B('Wide push-ups', '12'), B('Feet-elevated push-ups', '10–12')] },
  { match: /pulldown|pull-?ups?|chin-?ups?|pullover/i, areas: ['back', 'biceps'], list: [
    G('Lat pulldown', 'Cable', '10'), G('Dumbbell pullover', 'Dumbbell', '12'), G('Assisted pull-up', 'Machine', '10'), G('Single-arm cable pulldown', 'Cable', '12'),
    B('Pull-ups', '6–8', 'Pull-up bar'), B('Chin-ups', '6–8', 'Pull-up bar'), B('Inverted rows', '10', 'Bar or table')] },
  { match: /\brows?\b|arch hold/i, areas: ['back', 'biceps'], list: [
    G('Dumbbell row', 'Dumbbell', '10'), G('Seated cable row', 'Cable', '10'), G('Chest-supported row', 'Dumbbells', '10'), G('Machine row', 'Machine', '10'), G('Barbell row', 'Barbell', '8'),
    B('Inverted rows', '10', 'Bar or table'), B('Towel rows (door)', '12', 'Towel'), B('Arch hold', '30 s')] },
  { match: /leg curl|nordic|hamstring/i, areas: ['hamstrings'], list: [
    G('Leg curl', 'Machine', '12'), G('Dumbbell Romanian deadlift', 'Dumbbells', '10'), G('Stability ball leg curl', 'Ball', '12'), B('Nordic curl (assisted)', '5'), B('Single-leg glute bridge', '12 / leg')] },
  { match: /curl/i, areas: ['biceps'], list: [
    G('Dumbbell curl', 'Dumbbells', '12'), G('Hammer curl', 'Dumbbells', '12'), G('Cable curl', 'Cable', '12'), G('Barbell curl', 'Barbell', '10'), G('Preacher curl', 'Machine', '10'),
    B('Towel curls (door)', '12', 'Towel'), B('Chin-ups', 'max', 'Pull-up bar')] },
  { match: /shrug/i, areas: ['back', 'shoulders'], list: [
    G('Dumbbell shrug', 'Dumbbells', '15'), G('Barbell shrug', 'Barbell', '12'), G('Cable shrug', 'Cable', '15')] },
  { match: /calf|calves/i, areas: ['calves'], list: [
    G('Standing calf raise', 'Machine', '12'), G('Seated calf raise', 'Machine', '15'), G('Leg press calf raise', 'Leg press', '15'), G('Single-leg dumbbell calf raise', 'Dumbbell', '12')] },
  { match: /deadlift|hip thrust|good morning|back extension|bridge|pull-through|\brdl\b/i, areas: ['hamstrings', 'glutes', 'back'], list: [
    G('Dumbbell Romanian deadlift', 'Dumbbells', '10'), G('Hip thrust', 'Barbell', '10'), G('Romanian deadlift', 'Barbell', '8'), G('Cable pull-through', 'Cable', '12'), G('Back extension', 'Bench', '12'),
    B('Single-leg glute bridge', '12 / leg'), B('Glute bridge', '20')] },
  { match: /squat|leg press|lunge|leg extension|split|step-?ups?/i, areas: ['quads', 'glutes'], list: [
    G('Leg press', 'Machine', '10'), G('Goblet squat', 'Dumbbell', '12'), G('Hack squat', 'Machine', '10'), G('Bulgarian split squat', 'Dumbbells', '8 / leg'), G('Walking lunge', 'Dumbbells', '10 / leg'), G('Leg extension', 'Machine', '12'), G('Front squat', 'Barbell', '8'), G('Back squat', 'Barbell', '6'),
    B('Bodyweight squats', '20'), B('Jump squats', '12'), B('Reverse lunges', '12 / leg'), B('Step-ups', '12 / leg', 'Step or chair')] },
  { match: /plank|ab wheel|leg raise|knee raise|crunch|dead bug|hollow|sit-?ups?|russian twist|\babs\b|\bcore\b/i, areas: ['core'], list: [
    G('Cable crunch', 'Cable', '15'), B('Plank', '45 s'), B('Ab wheel', '10', 'Ab wheel'), B('Hanging leg raise', '10', 'Pull-up bar'), B('Dead bugs', '12 / side'), B('Side plank', '30 s / side'), B('Hollow hold', '30 s')] }
];

// For typed exercises named by the muscle rather than the movement ("chest machine", "back work").
const WORDS = [
  [/chest|pec/i, ['chest']], [/\bback\b|\blats?\b/i, ['back']], [/shoulder|delt/i, ['shoulders']], [/bicep/i, ['biceps']], [/tricep/i, ['triceps']],
  [/\barms?\b/i, ['biceps', 'triceps']], [/quad/i, ['quads']], [/glute|\bbutt\b/i, ['glutes']], [/\blegs?\b/i, ['quads', 'hamstrings', 'glutes']]
];

const groupOf = name => GROUPS.find(g => g.match.test(name));

/** Every stand-in as a library entry with the muscles its group works. */
export const SWAP_LIBRARY = GROUPS.flatMap(g => g.list.map(o => ({ ...o, areas: g.areas })));

/** Stand-ins for an exercise, minus anything already in the workout. Home workouts only get bodyweight options. */
export function findSwaps(name, { sport, skip = new Set() } = {}) {
  const g = groupOf(name);
  if (!g) return [];
  return g.list.filter(o => !skip.has(o.name.toLowerCase()) && (sport !== 'cal' || o.home));
}

/** Muscle areas a typed exercise works, or [] when the name gives no clue. */
export function areasFor(name) {
  const g = groupOf(name);
  if (g) return g.areas;
  return [...new Set(WORDS.filter(([re]) => re.test(name)).flatMap(([, a]) => a))];
}

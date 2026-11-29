import { createClient } from './vendor/supabase-2.45.4.js';
import { SUPABASE_URL, SUPABASE_KEY, VAPID_PUBLIC } from './config.js';
import { SPORTS, AREA_NAMES } from './sports.js';
import * as P from './planner.js';
import * as NU from './nutrition.js';
import { parseFoods, macrosFor, searchFoods } from './foods.js';
import { findSwaps, areasFor } from './swaps.js';
import * as CU from './custom.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const S = {
  user: null, profile: null, workouts: [], choice: null, rec: null, chosen: null, override: false, forceTrain: false,
  session: null, active: null, rpe: null, authMode: 'signin', started: false, ob: null, deferredInstall: null, timer: null,
  acts: [], foodByDay: {}, logDay: null, actDraft: null, foodDraft: null, supps: [], doses: {}
};

/* units: everything is stored metric; imperial is display only */
const KG_LB = 2.20462;
const imp = () => S.profile?.units === 'imperial';
const wUnit = () => imp() ? 'lb' : 'kg';
const wOut = kg => kg === '' || kg == null ? '' : imp() ? Math.round(kg * KG_LB) : +(+kg).toFixed(1);
const wIn = v => v === '' || v == null ? '' : imp() ? +(v / KG_LB).toFixed(2) : +v;
const fmtW = kg => `${wOut(kg)} ${wUnit()}`;
const fmtH = cm => { if (!cm) return ''; if (!imp()) return `${Math.round(cm)} cm`; const t = Math.round(cm / 2.54); return `${Math.floor(t / 12)}′${t % 12}″`; };
const n0 = n => Math.round(n).toLocaleString();
const bodyKg = () => +S.profile?.weight_kg || 75;
/* workouts plus logged extra activities, so recovery sees everything you did */
const allLoad = () => S.workouts.concat(S.acts.map(a => ({ status: 'extra', created_at: a.created_at, day: a.day, load: a.load })));
/* the user's own program is on */
const custom = () => CU.hasPlan(S.profile);
/* areas shown in recovery: own programs are muscle-based, so they track gym muscles */
const rSport = () => custom() ? (S.profile.sport === 'cal' ? 'cal' : 'gym') : S.profile.sport;

/* ---------------- helpers ---------------- */
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const todayKey = () => P.dateKey(new Date());
const todayRows = () => S.workouts.filter(w => w.day === todayKey());
const activeKey = () => 'rw-active-' + S.user.id;

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800);
}
function openSheet(id) {
  const el = $(id); el.hidden = false; $('#scrim').classList.add('on');
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  setTimeout(() => el.querySelector('button')?.focus(), 200);
}
function closeSheets() {
  $('#scrim').classList.remove('on');
  $$('.sheet.on').forEach(el => { el.classList.remove('on'); setTimeout(() => { if (!el.classList.contains('on')) el.hidden = true; }, 380); });
}
$('#scrim').addEventListener('click', closeSheets);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

function setTheme(t, save = true) {
  document.documentElement.dataset.theme = t;
  $$('[data-theme-pick]').forEach(b => b.setAttribute('aria-pressed', b.dataset.themePick === t));
  requestAnimationFrame(() => { $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); });
  try { localStorage.setItem('rw-theme', t); } catch (_) {}
  if (save && S.profile && S.profile.theme !== t) { S.profile.theme = t; saveProfile({ theme: t }); }
}

async function saveProfile(patch) {
  Object.assign(S.profile, patch);
  const { error } = await sb.from('profiles').update(patch).eq('id', S.user.id);
  if (error) toast("Couldn't save that setting. Check your connection.");
  return !error;
}

function show(id) {
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + id));
  const tabbed = ['today', 'log', 'week', 'history', 'settings'].includes(id);
  $('#tabs').hidden = !tabbed;
  $('#phone').classList.toggle('no-tabs', !tabbed);
  $$('#tabs button').forEach(b => b.dataset.go === id ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0);
  if (id === 'today') { renderToday(); renderSupps(); }
  if (id === 'log') renderLog();
  if (id === 'week') renderWeek();
  if (id === 'history') renderHistory();
  if (id === 'settings') renderSettings();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) show(b.dataset.go); });

addEventListener('online', () => $('#offline').hidden = true);
addEventListener('offline', () => $('#offline').hidden = false);
$('#offline').hidden = navigator.onLine;

/* ---------------- auth ---------------- */
const AUTH = {
  signin: { h: 'Welcome back.', l: "Sign in to see today's workout.", go: 'Sign in', sw: 'New here? Create an account', pass: true, email: true, ac: 'current-password' },
  signup: { h: 'Create your account.', l: 'Free. Your workouts are saved so every plan builds on the last.', go: 'Create account', sw: 'Already have an account? Sign in', pass: true, email: true, ac: 'new-password' },
  forgot: { h: 'Reset your password.', l: "We'll email you a link to set a new one.", go: 'Send reset link', sw: 'Back to sign in', pass: false, email: true },
  reset: { h: 'Choose a new password.', l: 'At least 10 characters, with upper and lower case letters and a number.', go: 'Save new password', sw: 'Back to sign in', pass: true, email: false, ac: 'new-password' }
};
function setAuthMode(m) {
  S.authMode = m; const a = AUTH[m];
  $('#auth-h').textContent = a.h; $('#auth-lede').textContent = a.l; $('#auth-go').textContent = a.go; $('#auth-switch').textContent = a.sw;
  $('#f-pass').hidden = !a.pass; $('#f-email').hidden = !a.email;
  $('#pass').autocomplete = a.ac || 'current-password';
  $('label[for=pass]').textContent = m === 'reset' ? 'New password' : 'Password';
  $('#auth-forgot').hidden = m !== 'signin';
  authMsg('');
}
function authMsg(text, err = false) { const m = $('#auth-msg'); m.hidden = !text; m.textContent = text; m.classList.toggle('err', err); }
$('#auth-switch').onclick = () => setAuthMode(S.authMode === 'signin' ? 'signup' : 'signin');
$('#auth-forgot').onclick = () => setAuthMode('forgot');

const WEAK_PASS = 'Use at least 10 characters, with upper and lower case letters and a number.';
const friendly = e => {
  const m = (e && e.message) || String(e);
  if (e?.code === 'weak_password' || /should (contain|be at least)/i.test(m)) return WEAK_PASS;
  if (/invalid login/i.test(m)) return 'That email and password don\'t match. Try again or reset your password.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/already registered/i.test(m)) return 'That email already has an account. Sign in instead.';
  if (/rate limit/i.test(m)) return 'Too many emails sent. Wait a few minutes and try again.';
  if (/fetch|network/i.test(m)) return 'No connection. Check your internet and try again.';
  return m;
};

$('#auth-form').addEventListener('submit', async e => {
  e.preventDefault();
  const email = $('#email').value.trim(), password = $('#pass').value, mode = S.authMode, a = AUTH[mode];
  if (a.email && !/^\S+@\S+\.\S+$/.test(email)) return authMsg('Enter a valid email address.', true);
  // sign-in is not checked here: older accounts may have shorter passwords
  if (a.pass && mode !== 'signin' && !(password.length >= 10 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password))) return authMsg(WEAK_PASS, true);
  const btn = $('#auth-go'); btn.disabled = true; const label = btn.textContent; btn.textContent = 'One moment…';
  try {
    const back = location.origin + location.pathname;
    if (mode === 'signin') { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; }
    if (mode === 'signup') {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: back } });
      if (error) throw error;
      if (!data.session) { setAuthMode('signin'); $('#email').value = email; authMsg(`Almost there. We sent a confirmation link to ${email}. Open it, then sign in here.`); }
    }
    if (mode === 'forgot') {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: back });
      if (error) throw error;
      authMsg(`If ${email} has an account, a reset link is on its way.`);
    }
    if (mode === 'reset') {
      const { error } = await sb.auth.updateUser({ password }); if (error) throw error;
      await sb.auth.signOut({ scope: 'others' }).catch(() => {});   // anyone still logged in elsewhere is kicked out
      toast('Password updated'); history.replaceState(null, '', location.pathname);
      const { data } = await sb.auth.getUser(); if (data.user) start(data.user, true);
    }
  } catch (err) { authMsg(friendly(err), true); }
  finally { btn.disabled = false; if (btn.textContent === 'One moment…') btn.textContent = label; }
});

sb.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY') { setAuthMode('reset'); show('auth'); hideBoot(); return; }
  if (event === 'SIGNED_IN' && session && S.authMode !== 'reset') setTimeout(() => start(session.user), 0);
  if (event === 'SIGNED_OUT') { S.started = false; S.user = null; setAuthMode('signin'); show('auth'); }
});

const hideBoot = () => $('#boot').classList.add('out');

/* ---------------- start ---------------- */
async function start(user, force = false) {
  if (S.started && !force && S.user?.id === user.id) return;
  S.started = true; S.user = user;
  try {
    let { data: profile, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (error) throw error;
    if (!profile) throw new Error('Profile missing');
    S.profile = profile;
    setTheme(profile.theme, false);
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== profile.timezone) saveProfile({ timezone: tz });
    await loadWorkouts();
    try { S.active = JSON.parse(localStorage.getItem(activeKey()) || 'null'); } catch (_) { S.active = null; }
    if (S.active && S.active.day !== todayKey() && Date.now() - S.active.startedAt > 12 * 3600e3) S.active = null;
    document.body.classList.add('intro');
    setTimeout(() => document.body.classList.remove('intro'), 2600);
    hideBoot();
    if (!profile.onboarded) startOnboarding('full');
    else if (!NU.hasBody(profile)) startOnboarding('profile', true);
    else { show('today'); goSupps(); }
  } catch (err) {
    S.started = false; hideBoot(); show('auth'); authMsg(friendly(err), true);
  }
}

async function loadWorkouts() {
  const since = new Date(); since.setDate(since.getDate() - 90);
  const { data, error } = await sb.from('workouts').select('*').gte('day', P.dateKey(since)).order('created_at', { ascending: false });
  if (error) throw error;
  S.workouts = data || [];
  const since2 = new Date(); since2.setDate(since2.getDate() - 30);
  const r = await sb.from('activities').select('*').gte('day', P.dateKey(since2)).order('created_at', { ascending: false });
  if (!r.error) S.acts = r.data || [];
  try { await loadSupps(); } catch (_) {}
}
async function loadFood(day) {
  const { data, error } = await sb.from('food_logs').select('*').eq('day', day).order('created_at');
  if (error) throw error;
  S.foodByDay[day] = data || [];
}

/* ---------------- onboarding ---------------- */
const ICONS = {
  gym: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  run: '<circle cx="14" cy="4.5" r="2"/><path d="M8 21l3-6 3 2v4M6 12l3-3 4 1 2 3 3 1M11 15l-1-5"/>',
  cal: '<circle cx="12" cy="4.5" r="2"/><path d="M4 9h16M12 9v6l-3 6M12 15l3 6"/>',
  bike: '<circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9 9h6l3.5 7.5M12 16.5 9 9M14 6h2"/>',
  swim: '<path d="M2 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M8 13l3-4 4 2 3-3"/><circle cx="17" cy="5" r="2"/>'
};
const SPORT_DESC = { gym: 'Splits by muscle group, weight progression', run: 'Easy, tempo, interval and long runs', cal: 'Bodyweight strength, no equipment needed', bike: 'Endurance, tempo and interval rides', swim: 'Technique, pace and endurance sets' };
const ORDER = ['gym', 'run', 'cal', 'bike', 'swim'];

/* mode: 'full' (new account, 6 steps) | 'sport' (change sport) | 'profile' (body, goal, food) */
function startOnboarding(mode, fromStart = false) {
  const p = S.profile;
  S.ob = {
    mode, fromStart, steps: mode === 'sport' ? [1] : mode === 'profile' ? [3, 4, 5] : [1, 2, 8, 3, 4, 5, 7, 6], i: 0, program: p.plan_mode || 'app',
    sport: p.sport || 'gym', days: p.days_per_week || 3, units: p.units || 'metric', sex: p.sex || null,
    goal: p.goal || null, injury: [...(p.injury_areas || [])], lifestyle: p.lifestyle || 'desk', track: !!p.track_food,
    age: NU.ageOf(p), height_cm: p.height_cm ? +p.height_cm : null, weight_kg: p.weight_kg ? +p.weight_kg : null
  };
  $('#ob-time').value = (p.reminder_time || '17:30').slice(0, 5);
  fillBody();
  show('onboard'); renderOnboarding();
}
const obStep = () => S.ob.steps[S.ob.i];
function fillBody() {
  const o = S.ob, im = o.units === 'imperial';
  $('#ob-age').value = o.age ?? '';
  $('#ob-hcm').value = o.height_cm ? Math.round(o.height_cm) : '';
  const tin = o.height_cm ? Math.round(o.height_cm / 2.54) : null;
  $('#ob-hft').value = tin ? Math.floor(tin / 12) : ''; $('#ob-hin').value = tin ? tin % 12 : '';
  $('#ob-w').value = o.weight_kg ? (im ? Math.round(o.weight_kg * KG_LB) : +o.weight_kg) : '';
  $('#ob-h-m').hidden = im; $('#ob-h-i').hidden = !im; $('#ob-w-u').textContent = im ? 'lb' : 'kg';
  $$('#ob-units [data-units]').forEach(b => b.setAttribute('aria-pressed', b.dataset.units === o.units));
}
/* read the About-you inputs into S.ob; returns an error message or '' */
function readBody() {
  const o = S.ob, im = o.units === 'imperial';
  const age = +$('#ob-age').value;
  const h = im ? ((+$('#ob-hft').value || 0) * 12 + (+$('#ob-hin').value || 0)) * 2.54 : +$('#ob-hcm').value;
  const wv = +$('#ob-w').value, w = im ? wv / KG_LB : wv;
  o.age = age || null; o.height_cm = h ? +h.toFixed(1) : null; o.weight_kg = w ? +w.toFixed(1) : null;
  if (!o.sex) return 'Pick male, female or other. It changes the calorie formula.';
  if (!age || age < 13 || age > 100) return 'Enter an age between 13 and 100.';
  if (!h || h < 120 || h > 230) return im ? 'Enter your height in feet and inches.' : 'Enter your height in cm (120–230).';
  if (!w || w < 30 || w > 300) return im ? 'Enter your weight in lb.' : 'Enter your weight in kg (30–300).';
  return '';
}
const obProfile = () => ({ ...S.profile, sex: S.ob.sex, birth_year: S.ob.age ? new Date().getFullYear() - S.ob.age : null, height_cm: S.ob.height_cm, weight_kg: S.ob.weight_kg, goal: S.ob.goal, lifestyle: S.ob.lifestyle, injury_areas: S.ob.injury });

function renderOnboarding() {
  const o = S.ob, step = obStep(), last = o.i === o.steps.length - 1;
  [1, 2, 3, 4, 5, 6, 7, 8].forEach(i => $('#ob-' + i).hidden = step !== i);
  $('#ob-step').textContent = o.mode === 'sport' ? 'Change sport' : o.mode === 'profile' ? `${o.i + 1} of ${o.steps.length}` : `Step ${o.i + 1} of ${o.steps.length}`;
  $('#ob-back').style.visibility = (o.i > 0 || o.mode !== 'full') ? 'visible' : 'hidden';
  $('#ob-back').textContent = o.i === 0 && o.fromStart ? 'Later' : '← Back';
  const skip = $('#ob-skip'), next = $('#ob-next');
  skip.hidden = true; next.disabled = false;

  if (step === 1) {
    $('#sports').innerHTML = ORDER.map(k => `<button type="button" class="sport" data-sport="${k}" aria-pressed="${k === o.sport}"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg></span><span><b>${SPORTS[k].name}</b><small>${SPORT_DESC[k]}</small></span><span class="tick"></span></button>`).join('');
    next.textContent = o.mode === 'sport' ? `Switch to ${SPORTS[o.sport].name}` : 'Continue';
  }
  if (step === 2) {
    $('#ob-days').textContent = o.days;
    const names = [...new Set(SPORTS[o.sport].splits[o.days].map(k => SPORTS[o.sport].templates[k].title))];
    $('#ob-days-note').textContent = `Your week will rotate: ${names.join(', ')}.`;
    next.textContent = 'Continue';
  }
  if (step === 8) {
    $$('#ob-mode [data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === o.program));
    next.textContent = 'Continue';
  }
  if (step === 3) {
    $$('#ob-sex [data-sex]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sex === o.sex));
    next.textContent = 'Continue';
  }
  if (step === 4) {
    $('#goals').innerHTML = Object.entries(NU.GOALS).map(([k, g]) => `<button type="button" class="sport noic" data-goal="${k}" aria-pressed="${k === o.goal}"><span><b>${g.name}</b><small>${g.desc}</small></span><span class="tick"></span></button>`).join('');
    $('#inj-wrap').hidden = o.goal !== 'injury';
    $('#inj').innerHTML = Object.entries(NU.INJURY_AREAS).map(([k, n]) => `<button type="button" class="chip" data-inj="${k}" aria-pressed="${o.injury.includes(k)}">${n}</button>`).join('');
    $('#ob-life').innerHTML = Object.entries(NU.LIFESTYLE).map(([k, l]) => `<button type="button" data-life="${k}" aria-pressed="${k === o.lifestyle}">${l.name}</button>`).join('');
    next.textContent = 'Continue'; next.disabled = !o.goal;
  }
  if (step === 5) {
    const t = NU.targets(obProfile());
    const gym = Math.round((5 - 1) * (o.weight_kg || 75));
    $('#ob-targets').innerHTML = t ? `<p class="eyebrow">Your daily target</p>
      <div class="tgt"><span class="num">${n0(t.kcal)}</span><span>kcal on a rest day</span></div>
      <div class="tgt-m"><div><small>Protein</small><b>${t.protein} g</b></div><div><small>Carbs</small><b>${t.carbs} g</b></div><div><small>Fat</small><b>${t.fat} g</b></div></div>
      <p class="note">${NU.GOALS[o.goal].name}${NU.goalPct(o.goal) ? ` (about ${Math.abs(NU.goalPct(o.goal))}% ${NU.goalPct(o.goal) < 0 ? 'under' : 'over'} maintenance, ${n0(t.maint)} kcal)` : ' (maintenance)'}. Training adds to it: an hour in the gym is about +${n0(gym)} kcal.${t.teen ? ' Under 18, so no calorie deficit: growing bodies need the energy.' : ''}</p>` : '';
    skip.hidden = false; skip.textContent = 'Not now'; next.textContent = 'Track it';
  }
  if (step === 6) {
    const ps = pushSupport();
    $('#ob-push-note').textContent = ps === 'ios-install'
      ? 'On iPhone, reminders work once Represted is on your home screen: tap Share → "Add to Home Screen", open it from the icon, then turn reminders on in Settings.'
      : ps === 'unsupported' ? "This browser can't show notifications. Try Chrome or Safari." : 'Tap "Turn on" and allow notifications when your browser asks.';
    const sr = S.supps.some(s => s.remind);
    $('#ob-6-lede').textContent = sr
      ? "We'll remind you on days you still have sessions left this week, never on days you've trained. Your supplement reminders stay on either way."
      : `We'll remind you on days you still have sessions left this week. Never on days you've trained. Prefer none? Tap "No reminders". You can turn them on later in Settings.`;
    skip.hidden = false; skip.textContent = sr ? 'No workout nudge' : 'No reminders'; next.textContent = 'Turn on';
  }
  if (step === 7) {
    renderSuppList($('#ob-supps'), true);
    const has = S.supps.length > 0;
    skip.hidden = has; skip.textContent = "I don't take any";
    next.textContent = has ? 'Continue' : 'Add one';
  }
  if (last && step === 5 && o.mode === 'profile') { next.textContent = 'Track it'; }
}
$('#sports').addEventListener('click', e => { const b = e.target.closest('.sport'); if (!b) return; S.ob.sport = b.dataset.sport; renderOnboarding(); });
$$('[data-ob-days]').forEach(b => b.onclick = () => { S.ob.days = clamp(S.ob.days + +b.dataset.obDays, 1, 7); renderOnboarding(); });
$('#ob-mode').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (!b) return; S.ob.program = b.dataset.mode; renderOnboarding(); });
$('#ob-sex').addEventListener('click', e => { const b = e.target.closest('[data-sex]'); if (!b) return; S.ob.sex = b.dataset.sex; renderOnboarding(); });
$('#ob-units').addEventListener('click', e => { const b = e.target.closest('[data-units]'); if (!b) return; readBody(); S.ob.units = b.dataset.units; fillBody(); });
$('#goals').addEventListener('click', e => { const b = e.target.closest('[data-goal]'); if (!b) return; S.ob.goal = b.dataset.goal; renderOnboarding(); });
$('#inj').addEventListener('click', e => { const b = e.target.closest('[data-inj]'); if (!b) return; const k = b.dataset.inj, a = S.ob.injury; a.includes(k) ? a.splice(a.indexOf(k), 1) : a.push(k); b.setAttribute('aria-pressed', a.includes(k)); });
$('#ob-life').addEventListener('click', e => { const b = e.target.closest('[data-life]'); if (!b) return; S.ob.lifestyle = b.dataset.life; renderOnboarding(); });
$('#ob-back').onclick = () => {
  const o = S.ob;
  if (obStep() === 3) readBody();
  if (o.i > 0) { o.i--; renderOnboarding(); scrollTo(0, 0); }
  else if (o.mode !== 'full') show(o.fromStart ? 'today' : 'settings');
};
async function obAdvance() {
  const o = S.ob;
  if (o.i < o.steps.length - 1) { o.i++; renderOnboarding(); scrollTo(0, 0); return; }
  await finishOnboarding(o.mode === 'full' ? o.remind : undefined);
}
$('#ob-next').onclick = async () => {
  const o = S.ob, step = obStep();
  if (o.mode === 'sport') {
    await saveProfile({ sport: o.sport }); S.chosen = null; S.override = false; toast(`Switched to ${SPORTS[o.sport].name}`); show('today'); return;
  }
  if (step === 3) { const err = readBody(); $('#ob-3-msg').hidden = !err; $('#ob-3-msg').textContent = err; if (err) return; }
  if (step === 4 && o.goal === 'injury' && !o.injury.length) { toast('Pick the injured area, or choose another goal'); return; }
  if (step === 5) o.track = true;
  if (step === 6) o.remind = true;
  if (step === 7 && !S.supps.length) { openSuppSheet(); return; }
  obAdvance();
};
$('#ob-skip').onclick = () => { const step = obStep(); if (step === 5) S.ob.track = false; if (step === 6) S.ob.remind = false; obAdvance(); };
async function finishOnboarding(remind) {
  const o = S.ob, btns = [$('#ob-next'), $('#ob-skip')];
  btns.forEach(b => b.disabled = true);
  const since = o.goal !== S.profile.goal || !S.profile.goal_since ? { goal_since: todayKey() } : {};
  const body = { ...since, sex: o.sex, birth_year: new Date().getFullYear() - o.age, height_cm: o.height_cm, weight_kg: o.weight_kg, goal: o.goal, injury_areas: o.goal === 'injury' ? o.injury : [], lifestyle: o.lifestyle, track_food: o.track, units: o.units };
  if (o.mode === 'profile') {
    await saveProfile(body);
    btns.forEach(b => b.disabled = false);
    S.chosen = null; toast('Saved. Your plan and targets are updated.'); show(o.fromStart ? 'today' : 'settings'); return;
  }
  await saveProfile({ ...body, sport: o.sport, days_per_week: o.days, reminder_time: $('#ob-time').value || '17:30', reminder_enabled: !!remind, onboarded: true, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  btns.forEach(b => b.disabled = false);
  if (o.program === 'custom') { openPlan('onboard'); toast('Last step: build your week'); }
  else { if (S.profile.plan_mode === 'custom') await saveProfile({ plan_mode: 'app' }); show('today'); }
  if ((remind || S.supps.some(s => s.remind)) && pushSupport() === 'ok') subscribePush().then(() => toast('Reminders on for this device')).catch(() => {});
  try { localStorage.setItem('rw-supp-ask-' + S.user.id, '1'); } catch (_) {}
}

/* ---------------- today ---------------- */
/* "Train today as": swap today's session for another sport without changing your main plan */
const curSport = () => S.altSport || S.profile.sport;
const planProfile = () => S.altSport ? { ...S.profile, sport: S.altSport } : S.profile;
const ALT_LABEL = { gym: 'Gym', cal: 'Home workout', run: 'Run / treadmill', bike: 'Bike / indoor', swim: 'Swim' };
const PLAN_WORD = { gym: 'the gym', cal: 'your home workout', run: 'your run', bike: 'your ride', swim: 'your swim' };
function compute() {
  const pp = planProfile();
  S.choice = P.chooseTemplate(pp, allLoad());
  if (S.altSport) S.choice = { ...S.choice, why: `Instead of ${PLAN_WORD[S.profile.sport]} today. ${S.choice.why.replace(/^Your first session\./, `First ${ALT_LABEL[S.altSport].toLowerCase()} session in Represted.`)}` };
  S.rec = P.recommendMinutes(pp, S.workouts, S.choice);
  if (S.chosen == null) S.chosen = S.rec.rec;
  const minutes = (!S.override && S.chosen > S.rec.rec + 5) ? S.rec.rec : S.chosen;
  S.session = P.buildSession(pp.sport, S.choice.tpl, minutes, S.workouts, pp, fmtW);
}
function altHTML() {
  const main = S.profile.sport, order = [main, ...['gym', 'cal', 'run', 'bike', 'swim'].filter(k => k !== main)];
  return `<div class="section" id="alt-sec"><div class="sec-head"><h2>Train today as</h2></div>
    <div class="chips scroll" role="group" aria-label="Type of session today">${order.map(k => `<button type="button" class="chip" data-alt="${k}" aria-pressed="${k === curSport()}">${ALT_LABEL[k]}${k === main ? ' · your plan' : ''}</button>`).join('')}</div>
    <p class="note" style="padding-bottom:0">${S.altSport ? `Just for today. Your ${SPORTS[S.profile.sport].name.split(' /')[0].toLowerCase()} plan picks up next time.` : `Can't make ${PLAN_WORD[S.profile.sport]} today? Pick another way to train. Every option counts toward your muscle recovery.`}</p></div>`;
}
function timeOptions(rec) {
  const base = [30, 45, 60, 90, 120];
  if (base.includes(rec)) return base;
  let near = 0; base.forEach((v, i) => { if (Math.abs(v - rec) < Math.abs(base[near] - rec)) near = i; });
  base[near] = rec; return base.sort((a, b) => a - b);
}
function readinessHTML(ready) {
  return Object.keys(ready).map(a => {
    const v = ready[a];
    return `<div class="rd"><span>${AREA_NAMES[a]}</span><div class="ready-bar" aria-hidden="true"><i class="${P.readinessClass(v)}" style="width:${v}%"></i></div><em>${P.readinessWord(v)} ${v}%</em></div>`;
  }).join('');
}
function weekPill() {
  const wk = custom() ? CU.weekCustom(S.profile.custom_plan, S.workouts) : P.weekPlan(S.profile, S.workouts, S.choice);
  $('#wk-pill').innerHTML = `<b>${wk.doneCount}/${wk.target}</b> this week`;
  return wk;
}

/* A small note on Today, built from the user's own numbers; a tap shows the next one */
function noteLines(wk) {
  const out = [];
  try {
    const r = P.readiness(rSport(), allLoad());
    const ks = Object.keys(r).filter(k => AREA_NAMES[k]);
    if (ks.length) {
      const lo = ks.reduce((a, b) => r[a] <= r[b] ? a : b), hi = ks.reduce((a, b) => r[a] >= r[b] ? a : b);
      if (r[lo] < 80) out.push(`Still recovering: ${AREA_NAMES[lo]} (${r[lo]}%).`);
      out.push(`Freshest right now: ${AREA_NAMES[hi]} (${r[hi]}%).`);
    }
  } catch (_) {}
  if (wk && wk.target) {
    out.push(wk.doneCount === 0 ? `0 of ${wk.target} this week. The first one is the hardest.`
      : wk.doneCount >= wk.target ? `${wk.doneCount} of ${wk.target} this week. Anything more is a bonus.`
      : `${wk.doneCount} of ${wk.target} sessions done this week.`);
  }
  const h = new Date().getHours();
  if (h >= 22 || h < 5) out.push('Late one. Keep it short and get some sleep.');
  return out;
}
let noteIdx = (() => { try { const i = (+localStorage.getItem('rw-note') || 0) + 1; localStorage.setItem('rw-note', i); return i; } catch (_) { return 0; } })();
function renderNote(wk) {
  const n = $('#today-note'), lines = S.active ? [] : noteLines(wk);
  n.hidden = !lines.length;
  if (!lines.length) return;
  n.textContent = lines[noteIdx % lines.length];
  n.onclick = () => {
    noteIdx++; try { localStorage.setItem('rw-note', noteIdx); } catch (_) {}
    n.textContent = lines[noteIdx % lines.length];
    n.classList.remove('slap'); void n.offsetWidth; n.classList.add('slap');
  };
}
document.addEventListener('click', e => {
  const b = e.target.closest('.top .brand'); if (!b) return;
  const i = b.querySelector('i'); i.classList.remove('rep'); void i.offsetWidth; i.classList.add('rep');
});

function renderToday() {
  if (!S.profile) return;
  compute();
  const now = new Date();
  $('#today-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const wk = weekPill();
  renderNote(wk);
  const rows = todayRows(), doneRow = rows.find(w => w.status === 'done'), restRow = rows.find(w => w.status !== 'done');
  const body = $('#today-body');
  stopTimer();

  if (S.active) return renderActive();

  if (doneRow) {
    const tmr = new Date(now); tmr.setDate(tmr.getDate() + 1); tmr.setHours(17, 0, 0, 0);
    const nc = custom() ? nextCustom() : null;
    const nextTitle = custom() ? (nc ? `${nc.name} on ${nc.when}` : '') : P.chooseTemplate(S.profile, allLoad(), tmr).tpl.title;
    const wl = windowLine();
    const setsDone = (doneRow.exercises || []).reduce((s, e) => s + (e.log || []).filter(x => x.done).length, 0);
    $('#today-title').textContent = 'Done for today';
    $('#today-why').textContent = `${doneRow.title} is logged. Recovery starts now. That's where you actually get better.`;
    body.innerHTML = `<div class="donebox"><span class="num">${doneRow.actual_min ?? '–'}′</span><p>${esc(doneRow.title)} · ${setsDone} sets/blocks logged · effort ${doneRow.rpe ?? '–'}/10 · about ${n0(NU.workoutKcal(doneRow, bodyKg()))} kcal burned</p>
      <p>${wk.doneCount >= wk.target ? `That's ${wk.doneCount} of ${wk.target} this week. Target hit, enjoy the rest days.` : nextTitle ? `Next time: <b style="color:var(--ink)">${esc(nextTitle)}</b>.` : ''}</p>${wl ? `<p class="win">${wl}</p>` : ''}</div>
      <button class="linkish golog" type="button" data-golog>Did something else today? Log it</button>
      <div class="section"><div class="sec-head"><h2>Recovery now</h2></div><div class="card">${readinessHTML(P.readiness(rSport(), allLoad()))}</div></div>`;
    return;
  }

  if (restRow) {
    const mine = /^custom:/.test(restRow.template || '');
    $('#today-title').textContent = 'Rest day';
    $('#today-why').textContent = restRow.status === 'moved'
      ? (mine ? `${restRow.title} moved to tomorrow, and the rest of your week moved back a day.` : `You moved ${restRow.title} to another day. It'll be waiting next time you train.`)
      : (mine ? `You skipped ${restRow.title}. The rest of your week stays on its days.` : `You skipped ${restRow.title} this week. Rest counts too.`);
    body.innerHTML = `<div class="donebox">${(w => w ? `<p class="win">${w}</p>` : '')(windowLine())}<p>Changed your mind? You can undo this until midnight.</p><div class="row"><button class="btn btn-primary" type="button" id="undo-rest">Undo, train today</button></div></div>
      <button class="linkish golog" type="button" data-golog>Did something else today? Log it</button>
      <div class="section"><div class="sec-head"><h2>Recovery</h2></div><div class="card">${readinessHTML(custom() ? P.readiness(rSport(), allLoad()) : S.choice.ready)}</div></div>`;
    $('#undo-rest').onclick = async () => {
      const ids = rows.filter(w => w.status !== 'done').map(w => w.id);
      const { error } = await sb.from('workouts').delete().in('id', ids);
      if (error) return toast("Couldn't change that. Check your connection.");
      S.workouts = S.workouts.filter(w => !ids.includes(w.id)); renderToday(); toast('Undone. Your plan is back.');
    };
    return;
  }

  if (custom()) return renderCustomToday();

  if (wk.doneCount >= wk.target && !S.forceTrain) {
    $('#today-title').textContent = 'Rest day';
    $('#today-why').textContent = `You've hit your ${wk.target} sessions this week. Rest is where the training pays off.`;
    body.innerHTML = `<div class="donebox">${(w => w ? `<p class="win">${w}</p>` : '')(windowLine())}<p>Feeling fresh and want more?</p><div class="row"><button class="btn btn-ghost" type="button" id="force">Plan a bonus session</button></div></div>
      <button class="linkish golog" type="button" data-golog>Did something else today? Log it</button>
      <div class="section"><div class="sec-head"><h2>Recovery</h2></div><div class="card">${readinessHTML(S.choice.ready)}</div></div>`;
    $('#force').onclick = () => { S.forceTrain = true; renderToday(); };
    return;
  }

  const { choice, rec, session } = S;
  $('#today-title').textContent = choice.tpl.title;
  $('#today-why').textContent = choice.why;
  const opts = timeOptions(rec.rec);
  const showAdvice = S.chosen > rec.rec + 5 && !S.override;
  body.innerHTML = `${altHTML()}
    <div class="section"><div class="sec-head"><h2>Recovery</h2></div><div class="card">${readinessHTML(choice.ready)}</div></div>
    <div class="section">
      <div class="sec-head"><h2>How long do you have?</h2></div>
      <div class="seg" role="group" aria-label="Time available">${opts.map(m => `<button type="button" data-m="${m}" class="${m === rec.rec ? 'best' : ''}" aria-pressed="${m === S.chosen}">${m}<small>${m === rec.rec ? 'best' : 'min'}</small></button>`).join('')}</div>
      ${showAdvice ? `<div class="advice" role="status"><h3>${rec.rec} minutes is enough today</h3><p>${esc(P.adviceText(rec.rec, rec.reasons))}</p>
        <div class="row"><button class="btn btn-primary" type="button" id="use-rec">Use ${rec.rec} min</button><button class="btn btn-ghost" type="button" id="keep">Keep ${S.chosen} min</button></div></div>` : ''}
    </div>
    <div class="section"><div class="dial"><div class="num">${session.minutes}</div><div class="unit">min<br>planned</div><div class="focus"><span class="muted" style="font-size:13px">Focus</span><b>${esc(choice.tpl.focus)}</b></div></div></div>
    <div class="section"><div class="sec-head"><h2>Today's workout</h2><button class="linkish" type="button" id="cant">Skip today's workout</button></div>
      <div class="card">${session.items.map((it, i) => exHTML(it, i, false)).join('')}</div></div>
    <button class="linkish golog" type="button" data-golog>Did something else today? Log it</button>
    <p class="disclaimer">General fitness guidance, not medical advice. Stop if something hurts.</p>
    <div class="cta"><button class="btn btn-primary" type="button" id="start">Start workout · ${session.minutes} min</button></div>`;
  body.querySelector('.seg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    S.chosen = +b.dataset.m; S.override = false; renderToday();
  });
  $('#use-rec')?.addEventListener('click', () => { S.chosen = rec.rec; S.override = false; renderToday(); toast(`Planned for ${rec.rec} minutes`); });
  $('#keep')?.addEventListener('click', () => { S.override = true; renderToday(); toast(`Planned for ${S.chosen} minutes`); });
  $('#cant').onclick = openCant;
  const on = body.querySelector('.chips.scroll [aria-pressed="true"]');
  if (on) on.parentElement.scrollLeft = on.offsetLeft - 16;
  $('#start').onclick = startWorkout;
}

/* ---------------- today, on the user's own program ---------------- */
const dayWhen = d => { const t = new Date(); t.setDate(t.getDate() + 1); return P.dateKey(d) === P.dateKey(t) ? 'tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long' }); };
/* the next day the plan has a workout, after today */
function nextCustom() {
  for (let i = 1; i <= 8; i++) {
    const d = new Date(); d.setDate(d.getDate() + i);
    const s = CU.planToday(S.profile.custom_plan, S.workouts, d);
    if (s?.work) return { name: s.work.name, when: dayWhen(d) };
  }
  return null;
}
/* ---------------- workout window ----------------
   When the next session's main muscles are back to ready (85%+), the window opens. Never the same day you
   already trained or chose rest, never before 07:00. The time is saved to the profile so the server can
   send a push the moment it opens. Returns { at: Date|null, title, open }. */
function workoutWindow() {
  const now = new Date(), load = allLoad();
  const settled = todayRows().length > 0;   // trained, skipped or moved today
  const morning = d => { const x = new Date(d); x.setHours(7, 0, 0, 0); return x; };
  let from = now;
  if (settled) { from = new Date(now); from.setDate(from.getDate() + 1); from = morning(from); }
  else if (now.getHours() < 7) from = morning(now);
  const avgOf = (r, areas) => areas.length ? areas.reduce((s, a) => s + (r[a] ?? 100), 0) / areas.length : 100;
  let title = '', test;
  if (custom()) {
    let day = null, work = null;
    for (let i = settled ? 1 : 0; i <= 8 && !work; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i);
      const s = CU.planToday(S.profile.custom_plan, S.workouts, d);
      if (s?.work) { day = i ? morning(d) : now; work = s.work; }
    }
    if (!work) return { at: null, title: '', open: false };
    if (day > from) from = day;
    title = work.name || 'Your workout';
    const areas = [...new Set((work.items || []).map(it => (it.areas?.length ? it.areas : CU.guessAreas(it.name))[0]).filter(Boolean))];
    test = t => avgOf(P.readiness(rSport(), load, t), areas) >= P.WINDOW_READY;
  } else {
    const wk = P.weekPlan(S.profile, S.workouts, S.choice);
    if (wk.doneCount >= wk.target) {   // weekly target hit: next window is next week
      const mon = new Date(now); mon.setDate(mon.getDate() + ((8 - mon.getDay()) % 7 || 7));
      from = morning(mon);
    }
    let pick = null;
    test = t => { const c = P.chooseTemplate(S.profile, load, t); if (c.key !== 'recovery' && c.prim >= P.WINDOW_READY) { pick = c; return true; } return false; };
    const at = P.windowOpens(test, from);
    title = pick?.tpl.title || '';
    return { at, title, open: !!at && at <= now };
  }
  const at = P.windowOpens(test, from);
  return { at, title, open: !!at && at <= now };
}
const windowWhen = d => {
  const t = new Date(), tm = new Date(); tm.setDate(tm.getDate() + 1);
  const day = P.dateKey(d) === P.dateKey(t) ? 'today' : P.dateKey(d) === P.dateKey(tm) ? 'tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long' });
  return `${day} around ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
};
/* one line for Today, and keep the profile's window time current for the push */
function windowLine() {
  let w;
  try { w = workoutWindow(); } catch (_) { return ''; }
  syncWindow(w);
  if (!w.at || w.open) return '';
  return `Next workout window opens ${windowWhen(w.at)}${w.title ? ` (${esc(w.title)})` : ''}.${S.profile.window_alert !== false ? " We'll ping you when it's open." : ''}`;
}
function syncWindow(w) {
  if (!w.at || w.open) return;   // already open: nothing to schedule
  const old = S.profile.window_at ? new Date(S.profile.window_at) : null;
  if (old && Math.abs(old - w.at) < 20 * 60e3 && S.profile.window_title === w.title) return;
  saveProfile({ window_at: w.at.toISOString(), window_title: (w.title || '').slice(0, 80) });
}

/* one planned exercise, ready to log: starts from the weight you last used for that exact name */
function customItem(it) {
  const l = newLift({ name: it.name, sets: it.sets, reps: it.reps, min: it.sets * 2 + 1, bw: !!it.bw });
  if (l.log[0].w === '' && it.w && !it.bw) { l.log.forEach(s => s.w = it.w); l.hint = `Start at ${fmtW(it.w)}`; }
  l.areas = it.areas || CU.guessAreas(it.name); l.nomin = true;
  return l;
}
function renderCustomToday() {
  const plan = S.profile.custom_plan, body = $('#today-body');
  const t = CU.planToday(plan, S.workouts);
  const pk = S.customPick && plan.days[S.customPick]?.items?.length ? S.customPick : null;
  const work = pk ? { key: pk, name: plan.days[pk].name, items: plan.days[pk].items } : t?.work;
  const ready = P.readiness(rSport(), allLoad());
  const golog = '<button class="linkish golog" type="button" data-golog>Did something else today? Log it</button>';
  const rCard = `<div class="section"><div class="sec-head"><h2>Recovery</h2></div><div class="card">${readinessHTML(ready)}</div></div>`;
  S.cWork = work || null;

  if (!work) {
    const nc = nextCustom();
    $('#today-title').textContent = 'Rest day';
    $('#today-why').textContent = `No workout on your plan today.${nc ? ` Next up: ${nc.name}, ${nc.when}.` : ''} Rest is where the training pays off.`;
    const days = CU.trainingDays(plan);
    body.innerHTML = `<div class="donebox"><p>Want to train anyway? Pick one of your workouts.</p><div class="chips planpick">${days.map(k => `<button type="button" class="chip" data-cpick="${k}">${esc(plan.days[k].name)}</button>`).join('')}</div></div>
      ${golog}${rCard}`;
    return;
  }

  const items = work.items.map(customItem);
  S.cItems = items;
  const areas = [...new Set(items.flatMap(it => it.areas.slice(0, 1)))].filter(a => a in ready);
  const tired = areas.filter(a => ready[a] < 60).map(a => AREA_NAMES[a].toLowerCase());
  const behind = t?.shifted && !pk ? (CU.weekday(new Date()) - work.key + 7) % 7 || 7 : 0;
  $('#today-title').textContent = work.name;
  $('#today-why').textContent = (areas.length ? `${areas.map(a => `${AREA_NAMES[a]} ${ready[a]}%`).join(' · ')} recovered.` : 'Your workout for today.')
    + (tired.length ? ` ${tired.join(' and ').replace(/^./, c => c.toUpperCase())} ${tired.length > 1 ? 'are' : 'is'} still recovering, so go by feel.` : '');
  const tag = behind ? `<span class="shiftnote">Plan moved back ${behind} day${behind > 1 ? 's' : ''}</span>` : '';
  const link = pk ? '<button class="linkish" type="button" id="unpick">Not today after all</button>' : '<button class="linkish" type="button" id="cant">Skip today\'s workout</button>';
  body.innerHTML = `${tag}
    <div class="section"><div class="sec-head"><h2>Today's workout</h2>${link}</div>
      <div class="card">${items.map((it, i) => exHTML(it, i, false)).join('')}</div>
      <p class="note">Tick each set as you finish it. Only ticked sets count toward muscle recovery, and the app times the session for you.</p></div>
    ${rCard}${golog}
    <p class="disclaimer">General fitness guidance, not medical advice. Stop if something hurts.</p>
    <div class="cta"><button class="btn btn-primary" type="button" id="start">Start workout</button></div>`;
  $('#cant')?.addEventListener('click', openCant);
  $('#unpick')?.addEventListener('click', () => { S.customPick = null; renderToday(); });
  $('#start').onclick = startCustom;
}
function startCustom() {
  const w = S.cWork, items = S.cItems;
  S.active = { day: todayKey(), startedAt: Date.now(), key: 'custom', custom: true, planDay: w.key, title: w.name, sport: S.profile.sport === 'cal' ? 'cal' : 'gym', minutes: items.reduce((s, it) => s + it.min, 0), items };
  saveActive(); renderToday(); toast("Let's go. Tap each set as you finish it.");
}
$('#today-body').addEventListener('click', e => {
  const b = e.target.closest('[data-cpick]'); if (!b) return;
  S.customPick = +b.dataset.cpick; renderToday(); scrollTo(0, 0);
});
/* "Skip today's workout": own programs get the two choices, the app's program keeps its extras */
function openCant() {
  const mine = custom();
  $('#cant-other').hidden = mine; $('#cant-short').hidden = mine;
  $('#cant-moved small').textContent = mine ? 'Today becomes a rest day. This workout moves to tomorrow and the rest of your week moves back a day' : 'Today becomes a rest day; this session comes back next time';
  $('#cant-skip small').textContent = mine ? 'Today becomes a rest day. The rest of your week stays on its days' : 'Counts as a rest day';
  openSheet('#sheet-cant');
}

function exHTML(it, i, live) {
  const meta = it.kind === 'lift'
    ? `${it.sets} × ${esc(it.reps)}${it.hint ? ' · ' + it.hint : ''}`
    : esc(it.desc || '');
  let log = '';
  const complete = live && it.log.every(s => s.done);
  if (live) {
    if (it.kind === 'lift') {
      const w = it.log[0]?.w ?? '';
      log = `<p class="sethelp">${it.bw ? 'Tap' : 'Weight, then tap'} each set when you finish it</p><div class="logrow">${it.bw ? '' : `<label class="wt"><input type="number" inputmode="decimal" step="${imp() ? 1 : 0.5}" min="0" value="${wOut(w)}" data-w="${i}" aria-label="${esc(it.name)} weight in ${wUnit()}"><span>${wUnit()}</span></label>`}
        <div class="sets">${it.log.map((s, k) => `<button type="button" class="set" data-i="${i}" data-k="${k}" aria-pressed="${s.done}" aria-label="${esc(it.name)} set ${k + 1}"><small>Set</small><b>${k + 1}</b></button>`).join('')}</div></div>
        ${it.extra ? `<button class="linkish exlink" type="button" data-rm-ex="${i}">Remove this exercise</button>` : `<button class="linkish exlink" type="button" data-swap="${i}" ${complete ? 'hidden' : ''}>${it.bw || S.active.sport === 'cal' ? 'Swap this exercise' : 'Machine taken? Swap it'}</button>`}`;
    } else {
      log = `<div class="logrow"><button type="button" class="blk" data-i="${i}" data-k="0" aria-pressed="${it.log[0].done}">${it.log[0].done ? 'Done ✓' : 'Mark done'}</button></div>`;
    }
  }
  return `<div class="ex${complete ? ' complete' : ''}"><span class="idx">${String(i + 1).padStart(2, '0')}</span><div><div class="exh"><h3>${esc(it.name)}${it.extra ? ' <span class="tag">Extra</span>' : ''}</h3>${it.nomin || (live && S.active?.custom) ? '' : `<span class="dur">${it.min} min</span>`}</div>${meta ? `<p>${meta}</p>` : ''}${log}</div></div>`;
}

/* ---------------- active workout ---------------- */
function saveActive() { try { localStorage.setItem(activeKey(), JSON.stringify(S.active)); } catch (_) {} }
function startWorkout() {
  const items = S.session.items.map(it => ({
    ...it,
    log: it.kind === 'lift'
      ? Array.from({ length: it.sets }, () => ({ w: it.w ?? '', r: parseInt(it.reps) || null, done: false }))
      : [{ done: false }]
  }));
  S.active = { day: todayKey(), startedAt: Date.now(), key: S.choice.key, title: S.choice.tpl.title, sport: curSport(), minutes: S.session.minutes, items };
  saveActive(); renderToday(); toast("Let's go. Tap each set as you finish it.");
}
function stopTimer() { clearInterval(S.timer); S.timer = null; }
function renderActive() {
  const a = S.active;
  $('#today-title').textContent = a.title;
  $('#today-why').textContent = 'Tap a set when you finish it. Change the weight if you need to; the next plan learns from it.';
  const total = a.items.reduce((s, it) => s + it.log.length, 0);
  $('#today-body').innerHTML = `
    <div class="live" role="timer" aria-label="Workout time"><i></i><span>In progress · <span id="prog"></span></span><b id="clock">0:00</b></div>
    <div class="section"><div class="card" id="live-list">${a.items.map((it, i) => exHTML(it, i, true)).join('')}</div>
      <button class="btn btn-ghost addex" type="button" id="add-extra">+ Add extra exercise</button></div>
    <div style="text-align:center"><button class="linkish" type="button" id="discard">Discard this workout</button></div>
    <div class="cta"><button class="btn btn-primary" type="button" id="finish">Finish workout</button></div>`;
  const prog = () => { const d = a.items.reduce((s, it) => s + it.log.filter(x => x.done).length, 0); $('#prog').textContent = `${d} of ${total} done`; };
  prog();
  const tick = () => { const s = Math.floor((Date.now() - a.startedAt) / 1000); $('#clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  tick(); S.timer = setInterval(tick, 1000);
  const list = $('#live-list');
  list.addEventListener('click', e => {
    const sw = e.target.closest('[data-swap]'); if (sw) return openSwap(+sw.dataset.swap);
    const rm = e.target.closest('[data-rm-ex]');
    if (rm) { const [gone] = a.items.splice(+rm.dataset.rmEx, 1); a.minutes = Math.max(1, a.minutes - gone.min); redrawActive(); toast(`${gone.name} removed`); return; }
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const it = a.items[+b.dataset.i], s = it.log[+b.dataset.k];
    s.done = !s.done; saveActive();
    b.setAttribute('aria-pressed', s.done);
    if (b.classList.contains('blk')) b.textContent = s.done ? 'Done ✓' : 'Mark done';
    const ex = b.closest('.ex'), whole = it.log.every(x => x.done);
    ex.classList.toggle('complete', whole);
    const swapBtn = ex.querySelector('[data-swap]'); if (swapBtn) swapBtn.hidden = whole;
    if (s.done && navigator.vibrate) navigator.vibrate(12);
    prog();
  });
  list.addEventListener('input', e => {
    const inp = e.target.closest('input[data-w]'); if (!inp) return;
    const kg = inp.value === '' ? '' : wIn(+inp.value);
    a.items[+inp.dataset.w].log.forEach(s => s.w = kg); saveActive();
  });
  $('#add-extra').onclick = () => {
    $('#extra-form').reset(); $('#extra-msg').hidden = true; openSheet('#sheet-extra');
    setTimeout(() => $('#extra-name').focus(), 260);
  };
  $('#discard').onclick = () => {
    if (!confirm('Discard this workout? Nothing will be saved.')) return;
    S.active = null; localStorage.removeItem(activeKey()); renderToday();
  };
  $('#finish').onclick = () => {
    if (!a.items.some(it => it.log.some(s => s.done)) && !confirm("You haven't ticked any sets, so nothing will count toward your muscles. Save anyway?")) return;
    S.rpe = null; $('#fin-save').disabled = true; renderRPE(); openSheet('#sheet-finish'); };
}
function redrawActive() { saveActive(); stopTimer(); renderActive(); }

/* A lift added mid-workout, starting from the weight last used for that exercise name. */
function newLift({ name, sets, reps, min, step = 2.5, bw = false, extra = false, gentle = false }) {
  const n = name.toLowerCase();
  let last = null;
  for (const w of S.workouts) { if (w.status === 'done') last = (w.exercises || []).find(x => x.name?.toLowerCase() === n); if (last) break; }
  const ws = (last?.log || []).map(s => +s.w).filter(v => v > 0);
  const kg = !bw && ws.length ? Math.max(...ws) : '';
  const hint = gentle ? 'Light, pain-free range · stop at effort 6' : kg ? `Last: ${fmtW(kg)}` : bw || extra ? '' : 'First time: pick a weight you could do 2 more reps with';
  const id = 'x-' + n.replace(/[^a-z0-9]+/g, '-').slice(0, 40);
  return { id, kind: 'lift', name, sets, reps, min, step, bw, extra, gentle, hint, log: Array.from({ length: sets }, () => ({ w: kg, r: parseInt(reps) || null, done: false })) };
}

/* ---------------- machine taken: swap an exercise ---------------- */
let swapI = null, swapOpts = [];
function openSwap(i) {
  const a = S.active, it = a.items[i];
  swapI = i;
  swapOpts = findSwaps(it.name, { sport: a.sport, skip: new Set(a.items.map(x => x.name.toLowerCase())) }).filter(o => P.injurySafe(o.name, S.profile)).slice(0, 5);   // five keeps "type your own" on screen
  $('#swap-h').textContent = `Swap ${it.name}`;
  const ticked = it.log.some(s => s.done);
  $('#swap-note').textContent = (swapOpts.length ? 'Same muscles, different equipment. Pick one that’s free.' : 'Type what you’ll do instead.') + (ticked ? ' Sets you already ticked on this exercise will be cleared.' : '');
  $('#swap-opts').innerHTML = swapOpts.map((o, k) => `<button class="opt" type="button" data-pick="${k}">${esc(o.name)}<small>${esc(o.gear)} · ${it.sets} × ${esc(o.reps)}</small></button>`).join('');
  $('#swap-form').reset(); $('#swap-msg').hidden = true;
  openSheet('#sheet-swap');
}
function applySwap(name, reps, bw) {
  const a = S.active, old = a.items[swapI];
  const item = newLift({ name, sets: old.sets, reps, min: old.min, step: old.step, bw, gentle: old.gentle });
  if (old.areas) { const g = CU.guessAreas(name); item.areas = g.length ? g : old.areas; item.nomin = old.nomin; }   // a swap works the same muscles
  a.items[swapI] = item;
  closeSheets(); redrawActive(); toast(`Swapped to ${name}`);
}
$('#swap-opts').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b) return;
  const o = swapOpts[+b.dataset.pick]; applySwap(o.name, o.reps, o.bw);
});
$('#swap-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#swap-name').value.trim();
  if (!name) { const m = $('#swap-msg'); m.textContent = 'Type the exercise you’ll do instead.'; m.hidden = false; return; }
  const old = S.active.items[swapI];
  applySwap(name.slice(0, 60), /\d\s*s\b/i.test(old.reps) ? '10' : old.reps, false);   // "45 s" holds don't carry over to a typed lift
});

/* ---------------- add an exercise that wasn't planned ---------------- */
$('#extra-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#extra-name').value.trim().slice(0, 60), sets = Math.round(+$('#extra-sets').value), reps = $('#extra-reps').value.trim().slice(0, 12);
  const m = $('#extra-msg');
  if (!name) { m.textContent = 'Type what you did.'; m.hidden = false; return; }
  if (!(sets >= 1 && sets <= 10)) { m.textContent = 'Sets needs to be between 1 and 10.'; m.hidden = false; return; }
  if (!reps) { m.textContent = 'Add how many reps, or a time like 45 s.'; m.hidden = false; return; }
  const a = S.active, item = newLift({ name, sets, reps, min: sets * 2 + 1, extra: true });
  a.items.push(item); a.minutes += item.min;
  closeSheets(); redrawActive(); toast(`${name} added`);
  setTimeout(() => $('#live-list .ex:last-child')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 380);
});

/* Finished sets of extra exercises count toward those muscles' recovery. */
function withExtraLoad(load, items) {
  const out = { ...load };
  for (const it of items) {
    if (!it.extra) continue;
    const done = it.log.filter(s => s.done).length;
    for (const area of areasFor(it.name)) out[area] = Math.min(120, (out[area] || 0) + done * 6);
  }
  return out;
}

function renderRPE() {
  $('#rpe').innerHTML = Array.from({ length: 10 }, (_, i) => `<button type="button" data-r="${i + 1}" aria-pressed="${S.rpe === i + 1}">${i + 1}</button>`).join('');
}
$('#rpe').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.rpe = +b.dataset.r; renderRPE(); $('#fin-save').disabled = false; });
$('#fin-save').onclick = async () => {
  const a = S.active, btn = $('#fin-save'); btn.disabled = true; btn.textContent = 'Saving…';
  const elapsed = (Date.now() - a.startedAt) / 60000;
  // own programs: the real time from Start to Finish. The app's program caps odd timer values at its plan.
  const actual = a.custom ? clamp(Math.round(elapsed), 1, 300) : Math.round(elapsed < 10 ? a.minutes : Math.min(elapsed, a.minutes * 1.5));
  const row = {
    day: a.day, status: 'done', sport: a.sport, template: a.custom ? 'custom:' + a.planDay : a.key, title: a.title, planned_min: a.minutes, actual_min: actual, rpe: S.rpe,
    exercises: a.items.map(({ id, kind, name, sets, reps, min, log, bw, areas }) => ({ id, kind, name, sets, reps, min, bw: !!bw, ...(areas ? { areas } : {}), log: log.map(s => ({ ...s, w: s.w === '' ? null : +s.w })) })),
    load: a.custom ? CU.customLoad(a.items, S.rpe) : withExtraLoad(P.sessionLoad(SPORTS[a.sport].templates[a.key], actual, S.rpe), a.items)
  };
  const { data, error } = await sb.from('workouts').insert(row).select().single();
  btn.textContent = 'Save workout'; btn.disabled = false;
  if (error) return toast("Couldn't save. Check your connection and try again.");
  S.workouts.unshift(data); S.active = null; localStorage.removeItem(activeKey());
  closeSheets(); S.chosen = null; S.override = false; S.forceTrain = false; S.altSport = null; S.customPick = null;
  renderToday(); toast('Workout saved. Nice work.');
};

/* ---------------- can't train ---------------- */
$$('[data-cant]').forEach(b => b.onclick = async () => {
  const what = b.dataset.cant; closeSheets();
  if (what === 'short') { S.chosen = 20; S.override = true; renderToday(); toast('20-minute version ready'); return; }
  if (what === 'other') { setTimeout(() => { $('#alt-sec')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#alt-sec .chip:not([aria-pressed=true])')?.focus(); }, 380); return; }
  const cw = custom() ? S.cWork : null;
  const title = cw ? cw.name : S.choice.tpl.title;
  const row = { day: todayKey(), status: what, sport: S.profile.sport, template: cw ? 'custom:' + cw.key : S.choice.key, title, exercises: [], load: {} };
  const { data, error } = await sb.from('workouts').insert(row).select().single();
  if (error) return toast("Couldn't change that. Check your connection.");
  S.workouts.unshift(data); S.customPick = null; renderToday();
  toast(what === 'moved' ? (cw ? `${title} moved to tomorrow. Your week moved back a day.` : `${title} moved. Today is a rest day.`) : 'Skipped. Today is a rest day.');
});

/* ---------------- log: food + activity ---------------- */
$('#today-body').addEventListener('click', e => {
  const b = e.target.closest('[data-alt]'); if (!b || S.active) return;
  const k = b.dataset.alt;
  S.altSport = k === S.profile.sport ? null : k; S.chosen = null; S.override = false;
  renderToday();
  toast(S.altSport ? `${ALT_LABEL[k]} today` : 'Back to your plan');
});
$('#today-body').addEventListener('click', e => { if (e.target.closest('[data-golog]')) { S.logDay = todayKey(); show('log'); setTimeout(() => $('#act-text').focus(), 300); } });
const dayLabel = k => {
  const t = todayKey(), y = P.dateKey(new Date(Date.now() - 864e5));
  return k === t ? 'Today' : k === y ? 'Yesterday' : new Date(k + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};
const shiftDay = (k, n) => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return P.dateKey(d); };
$('#log-prev').onclick = () => { S.logDay = shiftDay(S.logDay, -1); S.actDraft = S.foodDraft = null; renderLog(); };
$('#log-next').onclick = () => { if (S.logDay < todayKey()) { S.logDay = shiftDay(S.logDay, 1); S.actDraft = S.foodDraft = null; renderLog(); } };

function dayBurn(day) {
  const kg = bodyKg();
  const ws = S.workouts.filter(w => w.day === day && w.status === 'done').map(w => ({ w, kcal: NU.workoutKcal(w, kg) }));
  const acts = S.acts.filter(a => a.day === day);
  return { ws, acts, total: ws.reduce((s, x) => s + x.kcal, 0) + acts.reduce((s, a) => s + a.kcal, 0) };
}

async function renderLog() {
  if (!S.profile) return;
  if (!S.logDay || S.logDay > todayKey()) S.logDay = todayKey();
  const day = S.logDay, p = S.profile, track = p.track_food && NU.hasBody(p);
  $('#log-day').textContent = dayLabel(day);
  $('#log-next').disabled = day >= todayKey();
  $('#log-phase').hidden = !p.goal;
  $('#log-phase').textContent = NU.phaseLabel(p);
  const burn = dayBurn(day);

  // activity list
  $('#act-total').textContent = burn.total ? `${n0(burn.total)} kcal` : '';
  const rows = [
    ...burn.ws.map(({ w, kcal }) => `<div class="entry"><div><span class="tag">Represted plan</span><b>${esc(w.title)}</b><small>${w.actual_min} min · effort ${w.rpe ?? '–'}/10</small></div><span class="k">${n0(kcal)}</span><span></span></div>`),
    ...burn.acts.map(a => `<div class="entry"><div><b>${esc(a.name)}</b><small>${a.minutes >= 60 ? (a.minutes / 60).toFixed(a.minutes % 60 ? 1 : 0) + ' h' : a.minutes + ' min'} · ${NU.EFFORT[a.effort].name.toLowerCase()}</small></div><span class="k">${n0(a.kcal)}</span><button class="x" type="button" data-del-act="${a.id}" aria-label="Remove ${esc(a.name)}">×</button></div>`)
  ];
  $('#act-list').innerHTML = rows.join('') || `<div class="empty"><b>Nothing logged ${day === todayKey() ? 'yet today' : 'this day'}</b>Type anything you did below: a run, 2 h of bouldering, a wakeboard session.</div>`;
  renderActDraft();

  $('#food-sec').hidden = !track;
  $('#food-off').hidden = track;
  if (!track) {
    $('#log-title').textContent = burn.total ? `${n0(burn.total)} kcal burned` : 'Log your day';
    $('#log-lede').textContent = 'Workouts from your plan show up here on their own. Add anything else you did and it counts toward your recovery too.';
    $('#log-sum').innerHTML = '';
    return;
  }
  if (!(day in S.foodByDay)) {
    $('#food-list').innerHTML = `<div class="empty">Loading…</div>`;
    try { await loadFood(day); } catch (_) { $('#food-list').innerHTML = `<div class="empty"><b>Couldn't load</b>Check your connection.</div>`; return; }
    if (S.logDay !== day) return;
  }
  const foods = S.foodByDay[day];
  const eaten = foods.reduce((s, f) => ({ kcal: s.kcal + f.kcal, protein: s.protein + +f.protein, carbs: s.carbs + +f.carbs, fat: s.fat + +f.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const t = NU.dayTargets(NU.targets(p), burn.total);
  const left = t.kcal - eaten.kcal;
  $('#log-title').textContent = left >= 0 ? `${n0(left)} kcal left` : `${n0(-left)} kcal over`;
  $('#log-lede').textContent = burn.total ? `${n0(t.kcal - burn.total)} base + ${n0(burn.total)} burned = ${n0(t.kcal)} for ${day === todayKey() ? 'today' : 'this day'}.` : `${n0(t.kcal)} kcal target. Anything you burn gets added.`;
  const bar = (v, max) => `<div class="bar"><i class="${v > max * 1.05 ? 'over' : ''}" style="width:${Math.min(100, max ? v / max * 100 : 0)}%"></i></div>`;
  $('#log-sum').innerHTML = `<div class="trio"><div><small>Eaten</small><b>${n0(eaten.kcal)}</b></div><div><small>Burned</small><b>${n0(burn.total)}</b></div><div class="${left >= 0 ? 'left' : 'over'}"><small>${left >= 0 ? 'Left' : 'Over'}</small><b>${n0(Math.abs(left))}</b></div></div>
    <div class="card macros">
      <div class="mac"><span>Protein</span>${bar(eaten.protein, t.protein)}<em>${Math.round(eaten.protein)} / ${t.protein} g</em></div>
      <div class="mac"><span>Carbs</span>${bar(eaten.carbs, t.carbs)}<em>${Math.round(eaten.carbs)} / ${t.carbs} g</em></div>
      <div class="mac"><span>Fat</span>${bar(eaten.fat, t.fat)}<em>${Math.round(eaten.fat)} / ${t.fat} g</em></div>
    </div>`;
  $('#food-total').textContent = foods.length ? `${n0(eaten.kcal)} kcal` : '';
  $('#food-list').innerHTML = foods.map(f => `<div class="entry"><div><b>${esc(f.name)}</b><small>${f.amount ? esc(f.amount) + ' · ' : ''}P ${Math.round(f.protein)} · C ${Math.round(f.carbs)} · F ${Math.round(f.fat)}</small></div><span class="k">${n0(f.kcal)}</span><button class="x" type="button" data-del-food="${f.id}" aria-label="Remove ${esc(f.name)}">×</button></div>`).join('')
    || `<div class="empty"><b>Nothing eaten logged</b>Type it like you'd say it: "2 eggs, toast with butter, a coffee".</div>`;
  renderFoodDraft();
}

/* activities */
$('#act-form').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('#act-text').value.trim(); if (!text) return;
  let items = NU.parseActivities(text);
  if (!items.length) items = [{ key: 'other', name: text.slice(0, 60).replace(/^./, c => c.toUpperCase()), minutes: 30, guessedTime: true, effort: 2, known: false }];
  S.actDraft = items; renderActDraft();
});
function renderActDraft() {
  const el = $('#act-review'), d = S.actDraft;
  if (!d || !d.length) { el.innerHTML = ''; return; }
  const kg = bodyKg();
  el.innerHTML = `<div class="review">${d.map((a, i) => `<div class="rv" data-i="${i}">
      <div class="rv-h"><b>${esc(a.name)}<small>${n0(NU.activityKcal(a.key, a.minutes, a.effort, kg))} kcal${a.guessedTime ? ' · how long? 30 min guessed' : ''}</small></b><button class="x" type="button" data-rm aria-label="Remove">×</button></div>
      ${a.known ? '' : `<select data-kind aria-label="Closest activity">${NU.ACTIVITY_LIST.map(x => `<option value="${x.key}"${x.key === a.key ? ' selected' : ''}>${x.key === 'other' ? 'Something else (moderate)' : x.name}</option>`).join('')}</select>`}
      <div class="rv-row"><span class="num-in"><input type="number" inputmode="numeric" min="1" max="1440" value="${a.minutes}" data-min aria-label="Minutes"><i>min</i></span>
        <div class="pick sm" role="group" aria-label="Effort">${[1, 2, 3].map(e => `<button type="button" data-eff="${e}" aria-pressed="${a.effort === e}">${NU.EFFORT[e].name}</button>`).join('')}</div></div>
    </div>`).join('')}
    <div class="row"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="button" data-save>Save ${d.length > 1 ? d.length + ' activities' : 'activity'}</button></div></div>`;
}
$('#act-review').addEventListener('click', async e => {
  const d = S.actDraft; if (!d) return;
  const rv = e.target.closest('.rv'), i = rv ? +rv.dataset.i : -1;
  if (e.target.closest('[data-rm]')) { d.splice(i, 1); renderActDraft(); return; }
  const eff = e.target.closest('[data-eff]'); if (eff) { d[i].effort = +eff.dataset.eff; renderActDraft(); return; }
  if (e.target.closest('[data-cancel]')) { S.actDraft = null; renderActDraft(); return; }
  if (e.target.closest('[data-save]')) {
    const btn = e.target.closest('[data-save]'); btn.disabled = true;
    const kg = bodyKg(), day = S.logDay;
    const at = day === todayKey() ? new Date() : new Date(day + 'T18:00:00');
    const rows = d.map(a => ({ day, kind: a.key, name: a.name.slice(0, 80), minutes: clamp(Math.round(a.minutes) || 30, 1, 1440), effort: a.effort, kcal: NU.activityKcal(a.key, a.minutes, a.effort, kg), load: NU.activityLoad(a.key, a.minutes, a.effort), created_at: at.toISOString() }));
    const { data, error } = await sb.from('activities').insert(rows).select();
    btn.disabled = false;
    if (error) return toast("Couldn't save. Check your connection.");
    S.acts.unshift(...data); S.actDraft = null; $('#act-text').value = ''; S.chosen = null;
    toast(`Logged · ${n0(rows.reduce((s, r) => s + r.kcal, 0))} kcal burned`); renderLog();
  }
});
$('#act-review').addEventListener('change', e => {
  const d = S.actDraft, rv = e.target.closest('.rv'); if (!d || !rv) return;
  const a = d[+rv.dataset.i];
  if (e.target.matches('[data-kind]')) { a.key = e.target.value; if (a.name === 'Other activity' || !a.name) a.name = NU.ACTIVITIES[a.key].name; }
  if (e.target.matches('[data-min]')) { a.minutes = clamp(+e.target.value || 1, 1, 1440); a.guessedTime = false; }
  renderActDraft();
});
$('#act-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-del-act]'); if (!b) return;
  const { error } = await sb.from('activities').delete().eq('id', b.dataset.delAct);
  if (error) return toast("Couldn't remove that. Check your connection.");
  S.acts = S.acts.filter(a => a.id !== b.dataset.delAct); S.chosen = null; renderLog();
});

/* food */
let searchCtl = null;
$('#food-form').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('#food-text').value.trim(); if (!text) return;
  S.foodDraft = parseFoods(text).map(x => ({ ...x, name: x.food ? x.food.name : x.query.replace(/^./, c => c.toUpperCase()), results: null, manual: null }));
  renderFoodDraft();
  S.foodDraft.forEach((x, i) => { if (!x.food) runSearch(i); });
});
$('#food-text').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#food-form').requestSubmit(); } });
async function runSearch(i) {
  const x = S.foodDraft?.[i]; if (!x) return;
  const draft = S.foodDraft;
  x.searching = true; renderFoodDraft();
  try { x.results = await searchFoods(x.query); } catch (_) { x.results = []; }
  x.searching = false;
  if (S.foodDraft === draft) renderFoodDraft();
}
const draftMacros = x => x.food ? macrosFor(x.food, x.grams || 0) : x.manual ? { kcal: Math.round(+x.manual.kcal || 0), protein: +x.manual.protein || 0, carbs: +x.manual.carbs || 0, fat: +x.manual.fat || 0 } : null;
function renderFoodDraft() {
  const el = $('#food-review'), d = S.foodDraft;
  if (!d || !d.length) { el.innerHTML = ''; return; }
  const ready = d.every(x => draftMacros(x));
  const tot = d.reduce((s, x) => s + (draftMacros(x)?.kcal || 0), 0);
  el.innerHTML = `<div class="review">${d.map((x, i) => {
    const m = draftMacros(x);
    let body = '';
    if (x.food) body = `<div class="rv-row"><span class="num-in"><input type="number" inputmode="decimal" min="0" value="${x.grams}" data-g aria-label="Amount in grams"><i>g</i></span><span class="mac-l">P ${m.protein} · C ${m.carbs} · F ${m.fat}</span></div>
      ${x.food.ext ? '<span class="mac-l">From Open Food Facts</span>' : `<button class="linkish" type="button" data-wrong>Not this? Search instead</button>`}`;
    else if (x.searching) body = `<p class="mac-l">Looking up “${esc(x.query)}”…</p>`;
    else if (x.manual) body = `<div class="rv-row">${['kcal', 'protein', 'carbs', 'fat'].map(k => `<span class="num-in"><input type="number" inputmode="decimal" min="0" value="${x.manual[k] ?? ''}" data-man="${k}" aria-label="${k}"><i>${k === 'kcal' ? 'kcal' : k[0].toUpperCase() + ' g'}</i></span>`).join('')}</div>`;
    else body = `<select data-pick aria-label="Pick a match for ${esc(x.query)}"><option value="">${x.results?.length ? `Pick a match for “${esc(x.query)}”` : `No match for “${esc(x.query)}”`}</option>${(x.results || []).map((r, k) => `<option value="${k}">${esc(r.name)} · ${Math.round(r.kcal)} kcal/100 g</option>`).join('')}<option value="manual">Enter the numbers myself</option></select>`;
    return `<div class="rv" data-i="${i}"><div class="rv-h"><b>${esc(x.name)}${x.amount && x.food ? `<small>${esc(x.amount)}</small>` : ''}</b><span style="display:flex;align-items:center;gap:4px"><span class="k" style="font-family:Gabarito;font-weight:800">${m ? n0(m.kcal) + ' kcal' : ''}</span><button class="x" type="button" data-rm aria-label="Remove">×</button></span></div>${body}</div>`;
  }).join('')}
  <div class="row"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button><button class="btn btn-primary" type="button" data-save ${ready ? '' : 'disabled'}>Save · ${n0(tot)} kcal</button></div></div>`;
}
$('#food-review').addEventListener('click', async e => {
  const d = S.foodDraft; if (!d) return;
  const rv = e.target.closest('.rv'), i = rv ? +rv.dataset.i : -1;
  if (e.target.closest('[data-rm]')) { d.splice(i, 1); renderFoodDraft(); return; }
  if (e.target.closest('[data-wrong]')) { d[i].food = null; d[i].manual = null; runSearch(i); return; }
  if (e.target.closest('[data-cancel]')) { S.foodDraft = null; renderFoodDraft(); return; }
  if (e.target.closest('[data-save]')) {
    const btn = e.target.closest('[data-save]'); btn.disabled = true;
    const day = S.logDay;
    const rows = d.map(x => { const m = draftMacros(x); return { day, name: x.name.slice(0, 120), amount: x.food ? `${Math.round(x.grams)} g` : null, grams: x.food ? x.grams : null, kcal: clamp(m.kcal, 0, 10000), protein: +(+m.protein).toFixed(1), carbs: +(+m.carbs).toFixed(1), fat: +(+m.fat).toFixed(1) }; });
    const { data, error } = await sb.from('food_logs').insert(rows).select();
    btn.disabled = false;
    if (error) return toast("Couldn't save. Check your connection.");
    (S.foodByDay[day] ||= []).push(...data); S.foodDraft = null; $('#food-text').value = '';
    toast(`Logged · ${n0(rows.reduce((s, r) => s + r.kcal, 0))} kcal`); renderLog();
  }
});
$('#food-review').addEventListener('change', e => {
  const d = S.foodDraft, rv = e.target.closest('.rv'); if (!d || !rv) return;
  const x = d[+rv.dataset.i];
  if (e.target.matches('[data-g]')) x.grams = Math.max(0, +e.target.value || 0);
  if (e.target.matches('[data-pick]')) {
    const v = e.target.value;
    if (v === 'manual') x.manual = { kcal: '', protein: '', carbs: '', fat: '' };
    else if (v !== '') { const r = x.results[+v]; x.food = r; x.name = r.name; x.grams = Math.round(x.qty && !x.unit && x.qty !== 1 ? x.qty * r.unit : r.unit); }
  }
  if (e.target.matches('[data-man]')) x.manual[e.target.dataset.man] = e.target.value;
  renderFoodDraft();
});
$('#food-list').addEventListener('click', async e => {
  const b = e.target.closest('[data-del-food]'); if (!b) return;
  const { error } = await sb.from('food_logs').delete().eq('id', b.dataset.delFood);
  if (error) return toast("Couldn't remove that. Check your connection.");
  S.foodByDay[S.logDay] = (S.foodByDay[S.logDay] || []).filter(f => f.id !== b.dataset.delFood); renderLog();
});
$('#food-on').onclick = () => { if (!NU.hasBody(S.profile)) return startOnboarding('profile'); saveProfile({ track_food: true }).then(renderLog); };

/* ---------------- week ---------------- */
function renderWeek() {
  compute();
  const wk = custom() ? CU.weekCustom(S.profile.custom_plan, S.workouts) : P.weekPlan(S.profile, S.workouts, S.choice);
  $('#wk-title').textContent = `${wk.doneCount} of ${wk.target} done`;
  $('#wk-days').textContent = `${wk.target} days a week`;
  $('#week').innerHTML = wk.days.map(d => `<div class="day ${d.cls}"><small>${d.date.toLocaleDateString(undefined, { weekday: 'short' })}</small><b>${d.date.getDate()}</b><span>${esc(d.label)}</span></div>`).join('');
  const up = wk.days.filter(d => d.cls === 'today' || d.cls === 'planned');
  $('#upnext').innerHTML = up.length
    ? up.map(d => `<div class="log"><span class="when">${d.cls === 'today' ? 'Today' : d.date.toLocaleDateString(undefined, { weekday: 'short' })}</span><div><b>${esc(d.label)}</b></div><span></span></div>`).join('')
    : `<div class="empty"><b>Nothing else this week</b>Enjoy the rest. Next week's plan starts Monday.</div>`;
}

/* ---------------- history ---------------- */
function renderHistory() {
  const ws = S.workouts.filter(w => w.status === 'done');
  $('#hist-count').innerHTML = `<b>${ws.length}</b> in 90 days`;
  $('#hist-ready').innerHTML = readinessHTML(P.readiness(rSport(), allLoad()));
  if (!ws.length) { $('#history').innerHTML = `<div class="empty"><b>No workouts yet</b>Finish your first session and it shows up here.</div>`; return; }
  $('#history').innerHTML = ws.map(w => {
    const d = new Date(w.day + 'T12:00:00');
    const lines = (w.exercises || []).map(e => {
      const n = (e.log || []).filter(s => s.done).length;
      if (e.kind === 'lift') { const wt = Math.max(0, ...(e.log || []).map(s => +s.w || 0)); return `${esc(e.name)}: ${n}/${e.sets} sets × ${esc(e.reps)}${wt ? ` @ ${fmtW(wt)}` : ''}`; }
      return `${esc(e.name)}: ${e.min} min${n ? ' ✓' : ''}`;
    });
    return `<details><summary class="log"><span class="when">${d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span><div><b>${esc(w.title)}</b><p class="muted" style="font-size:14px">Effort ${w.rpe ?? '–'}/10</p></div><span class="num">${w.actual_min ?? '–'}′</span></summary><div class="more">${lines.join('<br>') || 'No details logged'}</div></details>`;
  }).join('');
}

/* ---------------- supplements ---------------- */
/* name → [usual amount, usual time]; only fills fields the user hasn't touched */
const SUPP_SUGG = {
  'Creatine': ['5 g', '08:00'], 'Protein powder': ['1 scoop', ''], 'Vitamin D': ['', '08:00'], 'Omega-3': ['', '08:00'],
  'Multivitamin': ['', '08:00'], 'Magnesium': ['', '21:30'], 'Zinc': ['', '21:30'], 'Vitamin C': ['', '08:00'],
  'Iron': ['', '08:00'], 'Vitamin B12': ['', '08:00'], 'Electrolytes': ['', ''], 'Pre-workout': ['1 scoop', ''],
  'Ashwagandha': ['', '21:30'], 'Collagen': ['', '08:00'], 'Melatonin': ['', '22:00'], 'Probiotic': ['', '08:00']
};
const hm = t => String(t).slice(0, 5);
const toMin = t => { const [h, m] = hm(t).split(':').map(Number); return h * 60 + m; };
const tLabel = t => { const [h, m] = hm(t).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const doseKey = (id, slot) => id + '|' + hm(slot);
const suppAskKey = () => 'rw-supp-ask-' + S.user.id;

async function loadSupps() {
  const r = await sb.from('supplements').select('*').order('created_at');
  if (r.error) return;
  S.supps = r.data || [];
  if (!S.supps.length) { S.doses = {}; return; }
  const d = await sb.from('supplement_doses').select('supplement_id, slot, taken_at').eq('day', todayKey());
  if (!d.error) { S.doses = {}; for (const x of d.data || []) S.doses[doseKey(x.supplement_id, x.slot)] = x; }
}

/* Today: every supplement × time, in time order, tap to tick off */
function renderSupps() {
  const el = $('#today-supps'); if (!el || !S.profile) return;
  const disc = $('#today-body .disclaimer');   // keep the fine print last, and only once
  if (disc) { el.parentElement.querySelectorAll(':scope > .disclaimer').forEach(d => d.remove()); el.after(disc); }
  const slots = S.supps.flatMap(s => s.times.map(t => ({ s, slot: hm(t) }))).sort((a, b) => toMin(a.slot) - toMin(b.slot));
  if (!slots.length) {
    let asked = false; try { asked = !!localStorage.getItem(suppAskKey()); } catch (_) {}
    el.innerHTML = asked ? '' : `<div class="section"><div class="card pad ask-card"><b>Take any supplements?</b><p class="note" style="padding:0">Add them with the times you take them and Represted reminds you at each one.</p>
      <div class="row"><button class="btn btn-ghost" type="button" data-supp-ask="no">I don't</button><button class="btn btn-primary" type="button" data-add-supp>Add them</button></div></div></div>`;
    return;
  }
  const now = new Date(), n = now.getHours() * 60 + now.getMinutes();
  const taken = slots.filter(x => S.doses[doseKey(x.s.id, x.slot)]?.taken_at).length;
  el.innerHTML = `<div class="section" id="supps"><div class="sec-head"><h2>Supplements</h2><span class="muted">${taken === slots.length ? 'All taken ✓' : `${taken} of ${slots.length} taken`}</span></div>
    <div class="card">${slots.map(x => {
      const k = doseKey(x.s.id, x.slot), on = !!S.doses[k]?.taken_at, due = !on && toMin(x.slot) <= n;
      const sub = [x.s.dose && esc(x.s.dose), on ? 'Taken' : due ? '<span class="due">Due</span>' : ''].filter(Boolean).join(' · ');
      return `<button type="button" class="supp${on ? ' on' : ''}" data-dose="${k}" aria-pressed="${on}" aria-label="${esc(x.s.name)} at ${tLabel(x.slot)}${on ? ', taken' : ''}"><span class="st">${tLabel(x.slot)}</span><span><b>${esc(x.s.name)}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="ck"></span></button>`;
    }).join('')}</div></div>`;
}
$('#today-supps').addEventListener('click', async e => {
  if (e.target.closest('[data-supp-ask]')) { try { localStorage.setItem(suppAskKey(), '1'); } catch (_) {} renderSupps(); toast('Got it. You can add supplements any time in Settings.'); return; }
  const b = e.target.closest('[data-dose]'); if (!b) return;
  const k = b.dataset.dose, [id, slot] = k.split('|'), prev = S.doses[k];
  const taken_at = prev?.taken_at ? null : new Date().toISOString();
  S.doses[k] = { ...(prev || {}), supplement_id: id, slot, taken_at }; renderSupps();
  const { error } = await sb.from('supplement_doses').upsert({ supplement_id: id, day: todayKey(), slot, taken_at }, { onConflict: 'supplement_id,day,slot' });
  if (error) { S.doses[k] = prev; renderSupps(); toast("Couldn't save that. Check your connection."); }
});

/* list used by onboarding and Settings */
function renderSuppList(el, onboarding = false) {
  const rows = S.supps.map(s => `<div class="supp-row"><div><b>${esc(s.name)}</b>${s.dose ? ` <span class="muted">· ${esc(s.dose)}</span>` : ''}<small>${s.times.map(tLabel).join(' · ')}${s.remind ? '' : ' · no reminder'}</small></div><button class="btn btn-ghost btn-sm" type="button" data-edit-supp="${s.id}" aria-label="Edit ${esc(s.name)}">Edit</button></div>`).join('');
  if (onboarding && !rows) { el.innerHTML = ''; return; }
  el.innerHTML = (rows ? `<div class="card">${rows}</div>` : `<div class="card pad"><p class="note" style="padding:0">None yet. Add each one with the times you take it and Represted reminds you at each one.</p></div>`)
    + `<button class="btn btn-ghost btn-sm add-supp" type="button" data-add-supp>+ ${rows ? 'Add another' : 'Add a supplement'}</button>`
    + (onboarding ? '' : '<p class="note" id="supp-push-note" hidden></p>');
  if (!onboarding) suppPushNote();
}
async function suppPushNote() {
  const note = $('#supp-push-note'); if (!note || !S.supps.some(s => s.remind)) return;
  const ps = pushSupport();
  let on = false;
  if (ps === 'ok' && Notification.permission === 'granted') { const reg = await navigator.serviceWorker.getRegistration(); on = !!(reg && await reg.pushManager.getSubscription()); }
  note.hidden = on;
  note.textContent = ps === 'ios-install' ? 'Reminders on iPhone need Represted on your home screen first (Share → "Add to Home Screen").'
    : 'Notifications are off on this device, so reminders won\'t show here. Turn them on under Reminders below.';
}
function refreshSupps() {
  if (!$('#ob-7').hidden && S.ob) renderOnboarding();
  if ($('#s-settings').classList.contains('on')) renderSuppList($('#set-supps'));
  renderSupps();
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-add-supp]')) return openSuppSheet();
  const ed = e.target.closest('[data-edit-supp]'); if (ed) openSuppSheet(ed.dataset.editSupp);
});

let suppEdit = null, suppTouched = false;
function setTimes(list) {
  $('#supp-times').innerHTML = list.map((t, i) => `<div class="trow"><input type="time" value="${t}" aria-label="Time ${i + 1}">${list.length > 1 ? `<button type="button" class="x" data-rm-time="${i}" aria-label="Remove time ${i + 1}">×</button>` : ''}</div>`).join('');
  $('#supp-addtime').hidden = list.length >= 6;
}
const curTimes = () => $$('#supp-times input').map(i => i.value);
function openSuppSheet(id) {
  const s = id ? S.supps.find(x => x.id === id) : null;
  suppEdit = s; suppTouched = !!s;
  $('#supp-h').textContent = s ? `Edit ${s.name}` : 'Add a supplement';
  $('#supp-name').value = s?.name || ''; $('#supp-dose').value = s?.dose || '';
  $('#supp-remind').checked = s ? s.remind : true;
  const have = new Set(S.supps.map(x => x.name.toLowerCase()));
  $('#supp-sugg').hidden = !!s;
  $('#supp-sugg').innerHTML = Object.keys(SUPP_SUGG).filter(n => !have.has(n.toLowerCase())).map(n => `<button type="button" class="chip" data-sugg="${n}" aria-pressed="false">${n}</button>`).join('');
  setTimes(s ? s.times.map(hm) : ['08:00']);
  const del = $('#supp-del'); del.hidden = !s; del.textContent = 'Delete'; delete del.dataset.armed;
  $('#supp-msg').hidden = true; $('#supp-save').disabled = false;
  openSheet('#sheet-supp');
}
$('#supp-sugg').addEventListener('click', e => {
  const b = e.target.closest('[data-sugg]'); if (!b) return;
  const n = b.dataset.sugg, [dose, time] = SUPP_SUGG[n];
  $$('#supp-sugg .chip').forEach(c => c.setAttribute('aria-pressed', c === b));
  $('#supp-name').value = n;
  if (!$('#supp-dose').dataset.typed) $('#supp-dose').value = dose;
  if (!suppTouched && time) setTimes([time]);
});
$('#supp-dose').addEventListener('input', e => { e.target.dataset.typed = e.target.value ? '1' : ''; });
$('#supp-times').addEventListener('input', () => { suppTouched = true; });
$('#supp-times').addEventListener('click', e => {
  const b = e.target.closest('[data-rm-time]'); if (!b) return;
  const t = curTimes(); t.splice(+b.dataset.rmTime, 1); suppTouched = true; setTimes(t);
});
$('#supp-addtime').onclick = () => {
  const t = curTimes(); const last = t.filter(Boolean).map(toMin).sort((a, b) => a - b).pop();
  t.push(last == null || last < 14 * 60 ? '20:00' : '08:00'); suppTouched = true; setTimes(t);
  $$('#supp-times input').pop().focus();
};
/* ask for notification permission inside the tap, before any network wait */
function ensurePush() {
  if (pushSupport() !== 'ok' || Notification.permission === 'denied') return Promise.resolve(false);
  const perm = Notification.permission === 'default' ? Notification.requestPermission() : Promise.resolve(Notification.permission);
  return perm.then(p => p === 'granted' ? subscribePush().then(() => true) : false).catch(() => false);
}
$('#supp-form').addEventListener('submit', async e => {
  e.preventDefault();
  const name = $('#supp-name').value.trim().replace(/\s+/g, ' '), dose = $('#supp-dose').value.trim() || null;
  const times = [...new Set(curTimes().filter(Boolean))].sort();
  const err = !name ? 'Give it a name, like Creatine or Vitamin D.' : !times.length ? 'Set the time you take it.' : '';
  const msg = $('#supp-msg'); msg.hidden = !err; msg.textContent = err; if (err) return;
  const remind = $('#supp-remind').checked;
  const pushP = remind ? ensurePush() : Promise.resolve(true);
  const btn = $('#supp-save'); btn.disabled = true;
  const row = { name, dose, times, remind };
  const { data, error } = suppEdit
    ? await sb.from('supplements').update(row).eq('id', suppEdit.id).select().single()
    : await sb.from('supplements').insert(row).select().single();
  btn.disabled = false;
  if (error) { msg.hidden = false; msg.textContent = "Couldn't save. Check your connection and try again."; return; }
  if (suppEdit) Object.assign(suppEdit, data); else S.supps.push(data);
  try { localStorage.setItem(suppAskKey(), '1'); } catch (_) {}
  closeSheets(); refreshSupps();
  const pushed = await pushP;
  const when = times.map(tLabel).join(' and ');
  toast(!remind ? `${name} saved` : pushed ? `${name} saved. Reminder at ${when}.` : pushSupport() === 'ios-install' ? `${name} saved. Add Represted to your home screen to get reminders.` : `${name} saved. Allow notifications to get reminders.`);
});
$('#supp-del').onclick = async () => {
  const del = $('#supp-del'); if (!suppEdit) return;
  if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = `Tap again to delete ${suppEdit.name}`; return; }
  const s = suppEdit;
  const { error } = await sb.from('supplements').delete().eq('id', s.id);
  if (error) { toast("Couldn't delete. Check your connection."); return; }
  S.supps = S.supps.filter(x => x.id !== s.id);
  closeSheets(); refreshSupps(); toast(`${s.name} removed`);
};
/* a notification tap opens app.html#supps */
function goSupps() {
  if (location.hash !== '#supps' || !S.profile?.onboarded) return;
  history.replaceState(null, '', location.pathname);
  if (!$('#s-today').classList.contains('on')) show('today');
  setTimeout(() => $('#supps')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
}
addEventListener('hashchange', async () => { if (location.hash === '#supps' && S.profile) { try { await loadSupps(); } catch (_) {} goSupps(); } });

/* ---------------- settings ---------------- */
function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return isIOS() && !isStandalone() ? 'ios-install' : 'unsupported';
  return 'ok';
}
function b64ToBytes(s) { const p = '='.repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function subscribePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
  const j = sub.toJSON();
  const { error } = await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint', ignoreDuplicates: true });
  if (error) throw error;
  return sub;
}
async function renderPushState() {
  const st = $('#push-state'), btn = $('#push-btn'), note = $('#push-note');
  const ps = pushSupport(); note.hidden = true; btn.hidden = true;
  if (ps === 'ios-install') { st.textContent = 'Needs home screen first'; note.hidden = false; note.textContent = 'On iPhone: tap Share → "Add to Home Screen", open Represted from the icon, then come back here.'; return; }
  if (ps === 'unsupported') { st.textContent = "This browser can't show notifications"; return; }
  if (Notification.permission === 'denied') { st.textContent = 'Blocked in browser settings'; note.hidden = false; note.textContent = "Notifications are blocked for this site. Allow them in your browser's site settings, then reload."; return; }
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub && Notification.permission === 'granted') { st.textContent = 'Notifications on ✓'; btn.hidden = false; btn.textContent = 'Send a test'; btn.dataset.mode = 'test'; }
  else { st.textContent = 'Notifications off'; btn.hidden = false; btn.textContent = 'Turn on'; btn.dataset.mode = 'on'; }
}
$('#push-btn').onclick = async () => {
  const btn = $('#push-btn');
  try {
    if (btn.dataset.mode === 'on') { await subscribePush(); toast('Reminders on for this device'); }
    else {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(`${SUPABASE_URL}/functions/v1/send-reminders`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ test: true }) });
      const j = await r.json().catch(() => ({}));
      toast(r.ok && j.sent ? 'Test sent. Check your notifications.' : "Couldn't send a test right now.");
    }
  } catch (err) { toast(err.message === 'denied' ? 'Notifications were not allowed' : "Couldn't turn on reminders"); }
  renderPushState();
};

function renderSettings() {
  const p = S.profile;
  $('#me-email').textContent = S.user.email;
  $('#set-sport').textContent = SPORTS[p.sport].name;
  $('#set-days').textContent = p.days_per_week;
  const own = custom(), pd = CU.trainingDays(p.custom_plan);
  $('#set-plan').textContent = own ? `Your own · ${pd.map(k => CU.WEEKDAYS[k - 1]).join(', ')}` : pd.length ? "The app's program · your own is saved" : "The app's program";
  $('#days-row').hidden = own;   // with your own program, the days come from it
  const t = NU.targets(p);
  $('#set-phase').textContent = p.goal ? NU.phaseLabel(p) + (p.goal === 'injury' && p.injury_areas?.length ? ' · ' + p.injury_areas.map(a => NU.INJURY_AREAS[a]).join(', ') : '') : 'Not set yet';
  $('#set-goal').textContent = NU.hasBody(p) ? `${fmtH(p.height_cm)} · ${fmtW(+p.weight_kg)} · ${NU.ageOf(p)} years` : 'Not set yet. Add it for goal-based plans and calories.';
  $$('#set-units [data-units]').forEach(b => b.setAttribute('aria-pressed', b.dataset.units === (p.units || 'metric')));
  $('#food-switch').checked = !!p.track_food;
  $('#set-kcal').textContent = t ? `${n0(t.kcal)} kcal a day, plus what you burn` : 'Needs your body details first';
  $('#rem-on').checked = p.reminder_enabled;
  $('#win-on').checked = p.window_alert !== false;
  $('#rem-time').value = (p.reminder_time || '17:30').slice(0, 5);
  setTheme(p.theme, false);
  renderSuppList($('#set-supps'));
  renderPushState();
  const inst = $('#install-note');
  if (isStandalone()) { inst.textContent = 'Installed on this device ✓'; $('#install-row').hidden = true; }
  else if (S.deferredInstall) { inst.textContent = 'Add Represted to your home screen so it opens like an app.'; $('#install-row').hidden = false; }
  else if (isIOS()) inst.textContent = 'In Safari, tap Share → "Add to Home Screen". It opens full screen like an app.';
  else inst.textContent = 'In Chrome, open the ⋮ menu → "Install app" or "Add to Home screen".';
}
/* ---------------- customize workouts: the builder ---------------- */
let PD = null;   // draft being edited: { from, days, dirty }
const clone = o => JSON.parse(JSON.stringify(o));
function openPlan(from) {
  const p = S.profile;
  PD = { from, days: clone(p.custom_plan?.days || {}), dirty: false };
  if (!Object.keys(PD.days).length) { for (const k of CU.suggestDays(p.days_per_week)) PD.days[k] = { name: '', items: [] }; }
  show('plan'); renderPlan();
}
const planKeys = () => Object.keys(PD.days).map(Number).sort((a, b) => a - b);
function renderPlan() {
  const keys = planKeys();
  $('#plan-days').innerHTML = CU.WEEKDAYS.map((d, i) => `<button type="button" data-pday="${i + 1}" aria-pressed="${keys.includes(i + 1)}" aria-label="${CU.WEEKDAY_LONG[i]}">${d}</button>`).join('');
  $('#plan-count').textContent = keys.length ? `${keys.length} day${keys.length > 1 ? 's' : ''} a week` : 'No days yet';
  $('#plan-app-wrap').hidden = S.profile.plan_mode !== 'custom';
  $('#plan-save').textContent = PD.from === 'onboard' ? 'Save and start' : 'Save my workouts';
  const names = `<datalist id="day-names">${CU.DAY_NAMES.map(n => `<option value="${n}">`).join('')}</datalist>`;
  $('#plan-list').innerHTML = names + (keys.length ? keys.map(k => {
    const d = PD.days[k], others = keys.filter(o => o !== k && PD.days[o].items.length);
    const rows = d.items.map((it, i) => {
      const wt = it.w && !it.bw ? ` · ${fmtW(it.w)}` : '';
      const mus = it.areas?.length ? `<small>${it.areas.map(a => AREA_NAMES[a]).join(', ')}</small>` : '<small class="warn">Tap ✎ to pick the muscles it works</small>';
      return `<div class="pex"><div><b>${esc(it.name)}</b><small>${it.sets} × ${esc(it.reps)}${wt}</small>${mus}</div>
        <div class="acts"><button type="button" data-up="${k}:${i}" aria-label="Move ${esc(it.name)} up" ${i ? '' : 'disabled'}>↑</button><button type="button" data-down="${k}:${i}" aria-label="Move ${esc(it.name)} down" ${i < d.items.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-edit="${k}:${i}" aria-label="Edit ${esc(it.name)}">✎</button></div></div>`;
    }).join('');
    return `<div class="section pday">
      <div class="pday-h"><span class="wd">${CU.WEEKDAYS[k - 1]}</span><input data-dname="${k}" value="${esc(d.name)}" maxlength="40" list="day-names" placeholder="Name it, e.g. Chest day" aria-label="${CU.WEEKDAY_LONG[k - 1]} workout name" autocomplete="off">
        ${others.length ? `<select data-copy="${k}" aria-label="Copy exercises from another day"><option value="">Copy…</option>${others.map(o => `<option value="${o}">${CU.WEEKDAYS[o - 1]}${PD.days[o].name ? ' · ' + esc(PD.days[o].name) : ''}</option>`).join('')}</select>` : ''}</div>
      <div class="card">${rows || '<div class="empty">No exercises yet</div>'}</div>
      <button class="btn btn-ghost addex" type="button" data-add-ex="${k}">+ Add exercise</button></div>`;
  }).join('') : '<div class="section"><div class="card"><div class="empty"><b>No training days</b>Tap the days you train above.</div></div></div>');
  $('#plan-msg').hidden = true;
}
$('#plan-days').addEventListener('click', e => {
  const b = e.target.closest('[data-pday]'); if (!b) return;
  const k = +b.dataset.pday, d = PD.days[k];
  if (d) {
    if (d.items.length && !confirm(`Make ${CU.WEEKDAY_LONG[k - 1]} a rest day? Its ${d.items.length} exercise${d.items.length > 1 ? 's' : ''} will be removed.`)) return;
    delete PD.days[k];
  } else PD.days[k] = { name: '', items: [] };
  PD.dirty = true; renderPlan();
});
$('#plan-list').addEventListener('input', e => { const i = e.target.closest('[data-dname]'); if (!i) return; PD.days[i.dataset.dname].name = i.value; PD.dirty = true; });
$('#plan-list').addEventListener('change', e => {
  const s = e.target.closest('[data-copy]'); if (!s || !s.value) return;
  const to = PD.days[s.dataset.copy], from = PD.days[s.value];
  if (to.items.length && !confirm(`Replace the ${to.items.length} exercise${to.items.length > 1 ? 's' : ''} on ${CU.WEEKDAY_LONG[s.dataset.copy - 1]}?`)) { s.value = ''; return; }
  to.items = clone(from.items); if (!to.name.trim()) to.name = from.name;
  PD.dirty = true; renderPlan(); toast(`Copied ${from.items.length} exercise${from.items.length > 1 ? 's' : ''}`);
});
$('#plan-list').addEventListener('click', e => {
  const add = e.target.closest('[data-add-ex]'); if (add) return openExEd(+add.dataset.addEx, null);
  const ed = e.target.closest('[data-edit]'); if (ed) { const [k, i] = ed.dataset.edit.split(':').map(Number); return openExEd(k, i); }
  const mv = e.target.closest('[data-up],[data-down]'); if (!mv) return;
  const [k, i] = (mv.dataset.up || mv.dataset.down).split(':').map(Number), j = mv.dataset.up ? i - 1 : i + 1, list = PD.days[k].items;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]]; PD.dirty = true; renderPlan();
  $(`[data-${mv.dataset.up ? 'up' : 'down'}="${k}:${j}"]`)?.focus();
});
const leavePlan = () => { const f = PD?.from; PD = null; show(f === 'settings' ? 'settings' : 'today'); };
$('#plan-back').onclick = () => { if (PD.dirty && !confirm('Leave without saving your changes?')) return; leavePlan(); };
$('#plan-save').onclick = async () => {
  for (const k of planKeys()) PD.days[k].name = PD.days[k].name.trim().replace(/\s+/g, ' ');
  const errs = CU.planErrors(PD), msg = $('#plan-msg');
  if (errs.length) { msg.innerHTML = errs.slice(0, 3).map(esc).join('<br>') + (errs.length > 3 ? `<br>…and ${errs.length - 3} more` : ''); msg.hidden = false; msg.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const btn = $('#plan-save'); btn.disabled = true;
  const plan = { days: Object.fromEntries(planKeys().map(k => [k, { name: PD.days[k].name, items: PD.days[k].items.map(({ name, sets, reps, w, bw, areas }) => ({ name, sets, reps, w: w || null, bw: !!bw, areas })) }])) };
  const ok = await saveProfile({ plan_mode: 'custom', custom_plan: plan, days_per_week: planKeys().length });
  btn.disabled = false;
  if (!ok) return;
  S.customPick = null; PD = null; show('today'); toast('Your workouts are saved');
};
$('#plan-use-app').onclick = async () => {
  if (!confirm("Switch to the app's program? Your own workouts stay saved, so you can switch back any time.")) return;
  if (await saveProfile({ plan_mode: 'app' })) { S.chosen = null; PD = null; show('today'); toast("Back on the app's program"); }
};
$('#edit-plan').onclick = () => openPlan('settings');

/* exercise editor: type to search the library, or keep your own name */
let EX = null;   // { k, i, areas, touched, reps0 }
function openExEd(k, i) {
  const it = i == null ? null : PD.days[k].items[i];
  EX = { k, i, areas: [...(it?.areas || [])], touched: !!it?.areas?.length, bw: !!it?.bw };
  $('#exed-h').textContent = it ? `Edit ${it.name}` : `Add exercise · ${CU.WEEKDAY_LONG[k - 1]}`;
  $('#exed-name').value = it?.name || ''; $('#exed-sets').value = it?.sets || 3; $('#exed-reps').value = it?.reps || '10';
  $('#exed-w').value = it?.w ? wOut(it.w) : ''; $('#exed-wu').textContent = wUnit(); $('#exed-w').step = imp() ? 1 : 0.5;
  $('#exed-save').textContent = it ? 'Save changes' : 'Add exercise';
  $('#exed-del').hidden = !it; $('#exed-msg').hidden = true; $('#exed-sugg').innerHTML = '';
  renderMuscles(); openSheet('#sheet-exed');
  if (!it) setTimeout(() => $('#exed-name').focus(), 260);
}
function renderMuscles() {
  $('#exed-muscles').innerHTML = CU.MUSCLES.map(a => `<button type="button" class="chip" data-mus="${a}" aria-pressed="${EX.areas.includes(a)}">${AREA_NAMES[a]}</button>`).join('');
  const name = $('#exed-name').value.trim();
  $('#exed-m-note').textContent = !name ? 'Recovery tracking uses these.' : !EX.areas.length && $('#exed-sugg').children.length ? 'Pick a match above, or tap the muscles it works.' : EX.areas.length ? (EX.touched ? 'Recovery tracking uses these.' : 'Filled in from the name. Tap to change.') : "Not sure what this one works. Tap the muscles so recovery stays right.";
}
function renderSugg() {
  const v = $('#exed-name').value, exact = CU.libraryEntry(v);
  const hits = CU.searchLibrary(v, 5).filter(e => e !== exact);
  $('#exed-sugg').innerHTML = hits.map(e => `<button class="opt" type="button" role="option" data-lib="${esc(e.name)}">${esc(e.name)}<small>${[e.gear, e.reps + ' reps', e.areas.map(a => AREA_NAMES[a]).filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</small></button>`).join('');
  $('#exed-name').setAttribute('aria-expanded', hits.length > 0);
}
$('#exed-name').addEventListener('input', () => {
  const v = $('#exed-name').value, lib = CU.libraryEntry(v);
  EX.bw = !!lib?.bw;
  if (!EX.touched) EX.areas = CU.guessAreas(v);
  renderSugg(); renderMuscles();
});
$('#exed-sugg').addEventListener('click', e => {
  const b = e.target.closest('[data-lib]'); if (!b) return;
  const lib = CU.libraryEntry(b.dataset.lib);
  $('#exed-name').value = lib.name; EX.bw = lib.bw; EX.areas = CU.guessAreas(lib.name); EX.touched = false;
  if (/^\d+$/.test(lib.reps) || !/^\d+$/.test($('#exed-reps').value)) $('#exed-reps').value = lib.reps;
  $('#exed-sugg').innerHTML = ''; $('#exed-name').setAttribute('aria-expanded', 'false');
  renderMuscles(); $('#exed-sets').focus();
});
$('#exed-muscles').addEventListener('click', e => {
  const b = e.target.closest('[data-mus]'); if (!b) return;
  const a = b.dataset.mus; EX.areas = EX.areas.includes(a) ? EX.areas.filter(x => x !== a) : [...EX.areas, a]; EX.touched = true;
  renderMuscles();
});
$('#exed-form').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#exed-name').value.trim().replace(/\s+/g, ' ').slice(0, 60), sets = Math.round(+$('#exed-sets').value), reps = $('#exed-reps').value.trim().slice(0, 12);
  const wv = $('#exed-w').value === '' ? null : +$('#exed-w').value, m = $('#exed-msg');
  const err = !name ? 'Type the exercise name.' : !(sets >= 1 && sets <= 10) ? 'Sets needs to be between 1 and 10.' : !reps ? 'Add how many reps, or a time like 45 s.'
    : wv != null && !(wv >= 0 && wv <= (imp() ? 2200 : 1000)) ? 'That weight looks off. Leave it empty if you’re not sure.' : !EX.areas.length ? 'Pick at least one muscle it works.' : '';
  m.textContent = err; m.hidden = !err; if (err) return;
  const lib = CU.libraryEntry(name);
  // areas keep their order: the first muscle takes the most fatigue
  const item = { name: lib ? lib.name : name, sets, reps, w: wv ? wIn(wv) : null, bw: !!lib?.bw && !wv, areas: [...EX.areas] };
  const list = PD.days[EX.k].items;
  if (EX.i == null) list.push(item); else list[EX.i] = item;
  PD.dirty = true; closeSheets(); renderPlan(); toast(EX.i == null ? `${item.name} added` : 'Saved');
});
$('#exed-del').onclick = () => {
  const [gone] = PD.days[EX.k].items.splice(EX.i, 1);
  PD.dirty = true; closeSheets(); renderPlan(); toast(`${gone.name} removed`);
};

$('#themes').addEventListener('click', e => { const b = e.target.closest('[data-theme-pick]'); if (b) setTheme(b.dataset.themePick); });
$('#change-sport').onclick = () => startOnboarding('sport');
$('#edit-body').onclick = () => startOnboarding('profile');

/* quick goal switch: bulk ⇄ cut etc., from Settings or the Log tab */
function openGoalSheet() {
  const p = S.profile;
  if (!NU.hasBody(p)) return startOnboarding('profile');
  $('#goal-opts').innerHTML = Object.entries(NU.GOALS).map(([k, g]) => {
    const t = NU.targets({ ...p, goal: k });
    return `<button class="opt" type="button" data-pick-goal="${k}" aria-pressed="${k === p.goal}"><span>${g.name} <span class="kc">· ${n0(t.kcal)} kcal</span></span><small>${g.desc}</small></button>`;
  }).join('');
  openSheet('#sheet-goal');
}
$('#change-goal').onclick = openGoalSheet;
$('#log-phase').onclick = openGoalSheet;
$('#goal-opts').addEventListener('click', async e => {
  const b = e.target.closest('[data-pick-goal]'); if (!b) return;
  const g = b.dataset.pickGoal; closeSheets();
  if (g === S.profile.goal) return;
  if (g === 'injury') { startOnboarding('profile'); S.ob.goal = 'injury'; S.ob.i = 1; renderOnboarding(); return; }   // needs the injured area
  await saveProfile({ goal: g, goal_since: todayKey(), injury_areas: [] });
  S.chosen = null;
  const t = NU.targets(S.profile);
  toast(`${NU.GOALS[g].phase || NU.GOALS[g].name} from today · ${n0(t.kcal)} kcal`);
  const cur = $$('.screen.on')[0]?.id?.slice(2); if (cur) show(cur);
});
$('#set-units').addEventListener('click', async e => { const b = e.target.closest('[data-units]'); if (!b) return; await saveProfile({ units: b.dataset.units }); renderSettings(); });
$('#food-switch').onchange = e => {
  if (e.target.checked && !NU.hasBody(S.profile)) { e.target.checked = false; startOnboarding('profile'); return; }
  saveProfile({ track_food: e.target.checked }); renderSettings();
};
let daysT;
$$('[data-step]').forEach(b => b.onclick = () => {
  const d = clamp(S.profile.days_per_week + +b.dataset.step, 1, 7);
  S.profile.days_per_week = d; $('#set-days').textContent = d;
  clearTimeout(daysT); daysT = setTimeout(() => saveProfile({ days_per_week: d }), 500);
});
$('#rem-on').onchange = e => saveProfile({ reminder_enabled: e.target.checked });
$('#win-on').onchange = e => { saveProfile({ window_alert: e.target.checked }); if (e.target.checked && pushSupport() === 'ok' && Notification.permission !== 'granted') subscribePush().catch(() => {}); };
$('#rem-time').onchange = e => { if (e.target.value) saveProfile({ reminder_time: e.target.value, last_reminded_on: null }); };
$('#signout').onclick = async () => { stopTimer(); await sb.auth.signOut(); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.deferredInstall = e; if ($('#s-settings').classList.contains('on')) renderSettings(); });
$('#install-btn').onclick = async () => { if (!S.deferredInstall) return; S.deferredInstall.prompt(); await S.deferredInstall.userChoice; S.deferredInstall = null; renderSettings(); };

/* Refresh when the app comes back after a while (new day, other device). */
let lastDay = todayKey();
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !S.profile) return;
  if (todayKey() !== lastDay) { lastDay = todayKey(); S.customPick = null; S.chosen = null; S.override = false; S.forceTrain = false; S.logDay = todayKey(); S.altSport = null; }
  try { await loadWorkouts(); } catch (_) {}
  if (!S.foodDraft) S.foodByDay = {};
  const cur = $$('.screen.on')[0]?.id?.slice(2);
  if (cur && cur !== 'onboard' && cur !== 'auth' && cur !== 'plan') show(cur);
});

/* ---------------- boot ---------------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  const isRecovery = /type=recovery/.test(location.hash);
  const { data: { session } } = await sb.auth.getSession();
  if (isRecovery) { setTimeout(() => { if (!$('#boot').classList.contains('out')) { setAuthMode('forgot'); show('auth'); hideBoot(); authMsg('That reset link has expired. Request a new one.', true); } }, 5000); return; }
  if (session) start(session.user); else { setAuthMode(/signup/.test(location.hash) ? 'signup' : 'signin'); show('auth'); hideBoot(); }
})();

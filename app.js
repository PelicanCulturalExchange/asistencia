/* Pelican · Asistencia — app de la tablet (PWA, funciona sin internet).
 * Modo demo: ENDPOINT vacío → datos de prueba guardados en la propia tablet.
 * Demo aislada: ?demo=1 (PIN 1234, jefe 0000) · &reset=1 reinicia · solo en demo: ?d=2026-10-19&t=08:52 (fecha/hora simuladas), &demo=day (jornada en curso), &bday=1 */
(() => {
'use strict';
const R = window.Rules, CFG = R.CFG, TZ_NAME = 'America/Guayaquil';
const qs = new URLSearchParams(location.search);
const ENDPOINT = (window.PEL_CONFIG && window.PEL_CONFIG.ENDPOINT) || '';   // URL de Apps Script (config.js)
const DEMO = !ENDPOINT || qs.has('demo');   // ?demo=1 → versión de prueba aislada (no toca datos reales)
let OFFICE = 'Oficina Quito';
const $ = s => document.querySelector(s);
const avImg = e => (e && e.avatar) ? `<img class="pic" alt="" src="${e.avatar}">` : esc(initials((e && e.name) || ''));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------------- Tiempo ---------------- */
const T = (() => {
  let base = null, real0 = 0, off = 0, okAt = 0;
  if (DEMO) {
    let d = qs.get('d') || R.ymd(Date.now());
    if (!qs.get('d') && (R.dow(d) === 0 || R.dow(d) === 6)) d = R.addDays(d, R.dow(d) === 0 ? 1 : 2);   // demo en fin de semana → lunes
    if (qs.get('t') || d !== R.ymd(Date.now())) { base = R.tsOf(d, qs.get('t') || '08:50'); real0 = Date.now(); }
  }
  return {
    now: () => base !== null ? base + (Date.now() - real0) : Date.now() + off,
    verified: () => navigator.onLine && (DEMO || Date.now() - okAt < 600000),
    setOffset(o) { off = o; okAt = Date.now(); }
  };
})();
const today = () => R.ymd(T.now());

/* ---------------- Equipo de demostración (en producción viene del panel de administración) ---------------- */
const std = h => ({ 1: h, 2: h, 3: h, 4: h, 5: h });
const FULL = ['09:00', '17:45'];
let TEAM = [
  { id: 'e1', name: 'Mateo', type: 'Planta', sched: std(FULL), lunch: true, rot: true },
  { id: 'e2', name: 'Alejo', type: 'Planta', sched: std(FULL), lunch: true, rot: true },
  { id: 'e3', name: 'Meli', type: 'Planta', sched: std(FULL), lunch: true, rot: true },
  { id: 'e4', name: 'Adrián', type: 'Planta', sched: std(FULL), lunch: true, rot: true },
  { id: 'e5', name: 'Jeff', type: 'Planta', sched: std(FULL), lunch: true, rot: true },
  { id: 'e6', name: 'Naomi', type: 'Medio tiempo', sched: std(['09:00', '13:00']), lunch: false, rot: false },
  { id: 'e7', name: 'Mafer', type: 'Medio tiempo', sched: { 1: ['14:00', '17:45'], 2: ['14:00', '17:45'], 4: ['14:00', '17:45'] }, lunch: false, rot: false },
  { id: 'boss', name: 'Elián', type: 'Dirección', boss: true, sched: std(FULL), lunch: true, rot: false }
];
let CTX = { holidays: {}, leaves: {}, extra: {} };
let PAUSED = [];
if (DEMO && qs.get('extra')) CTX.extra[qs.get('extra')] = { from: '09:00', to: '13:00', who: qs.get('who') ? qs.get('who').split(',') : null };
if (DEMO && qs.get('bday')) TEAM[4].bday = (qs.get('d') || R.ymd(Date.now())).slice(5);

const QUOTES = window.Quotes.QUOTES;
const MEDALS = {
  first: ['Primer vuelo', 'i-sun'], r3: ['Racha de 3', 'i-flame'], r5: ['Racha de 5', 'i-flame'], r10: ['Racha de 10', 'i-flame'],
  r20: ['Racha de 20', 'i-flame'], early: ['Madrugador', 'i-clock'], week: ['Semana perfecta', 'i-star']
};
const TYPE_LABEL = { in: 'ENTRADA', lunch_out: 'SALIDA A ALMUERZO', lunch_in: 'REGRESO DE ALMUERZO', out: 'SALIDA' };

/* ---------------- Base local (IndexedDB): las marcas se guardan primero en la tablet ---------------- */
let db;
const openDB = () => new Promise((res, rej) => {
  const r = indexedDB.open(DEMO ? 'pelican-demo' : 'pelican-asistencia', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('marks', { keyPath: 'id' });
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => rej(r.error);
});
const store = mode => db.transaction('marks', mode).objectStore('marks');
const dbAll = () => new Promise(res => { const q = store('readonly').getAll(); q.onsuccess = () => res(q.result); });
const dbPut = m => new Promise((res, rej) => { const q = store('readwrite').put(m); q.onsuccess = () => res(); q.onerror = () => rej(q.error); });
const dbPutMany = list => new Promise((res, rej) => { const t = db.transaction('marks', 'readwrite'); list.forEach(m => t.objectStore('marks').put(m)); t.oncomplete = res; t.onerror = () => rej(t.error); });

const S = { marks: [], flow: null, quotes: null, jar: null, outs: {}, premios: [] };
const hhmm = min => R.pad(Math.floor(min / 60)) + ':' + R.pad(min % 60);

/* ---------------- Datos de demostración ---------------- */
function rnd(seed) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function seedHistory(date) {
  const out = [], mo = date.slice(0, 7) + '-01';
  TEAM.forEach(e => {
    if (e.boss) return;
    const rand = rnd(e.id), mine = [];
    for (let d = mo; d < date; d = R.addDays(d, 1)) {
      if (!R.isWorkday(e, d, CTX)) continue;
      const base = R.toMin(R.schedFor(e, d)[0]), late = rand() < 0.12;
      const min = late ? base + 3 + Math.floor(rand() * 40) : base - 12 + Math.floor(rand() * 11);
      const ts = R.tsOf(d, hhmm(min)), sc = R.scoreIn(e, mine, CTX, ts);
      const m = { id: `${e.id}|${d}|in`, emp: e.id, date: d, type: 'in', ts, verified: true, synced: true, photo: null, late: sc.late, lateMin: sc.lateMin, fine: sc.fine, pts: sc.pts, bonus: sc.bonus, streak: sc.streak, early: sc.early };
      mine.push(m); out.push(m);
    }
  });
  return out;
}
function seedToday(date, all) {
  const plan = [['e1', 'in', '08:41'], ['e2', 'in', '08:55'], ['e3', 'in', '08:50'], ['e3', 'lunch_out', '13:05'],
    ['e4', 'in', '08:47'], ['e4', 'lunch_out', '12:38'], ['e5', 'in', '09:12'], ['e5', 'lunch_out', '12:30'],
    ['e6', 'in', '08:58'], ['e6', 'out', '13:00']];
  const out = [];
  plan.forEach(([id, type, t]) => {
    const e = TEAM.find(x => x.id === id), ts = R.tsOf(date, t), m = { id: `${id}|${date}|${type}`, emp: id, date, type, ts, verified: true, synced: true, photo: null };
    if (type === 'in') Object.assign(m, R.scoreIn(e, all.concat(out), CTX, ts));
    out.push(m);
  });
  return out;
}

/* ---------------- PIN (se compara con hash: funciona sin internet) ---------------- */
const PINS = {};
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function initPins() {
  if (!DEMO) { TEAM.forEach(e => PINS[e.id] = e.pin); return; }
  for (const e of TEAM) PINS[e.id] = await sha(`pel:${e.id}:1234`); PINS.boss = await sha('pel:boss:0000');
}
const LK = DEMO ? 'pel_demo_lock_' : 'pel_lock_';
const lockOf = id => JSON.parse(localStorage.getItem(LK + id) || '{"f":0,"u":0}');
async function checkPin(id, pin) {
  const l = lockOf(id);
  if (l.u > Date.now()) return 'locked';
  if (await sha(`pel:${id}:${pin}`) === PINS[id]) { localStorage.removeItem(LK + id); return 'ok'; }
  l.f++; if (l.f >= 5) { l.f = 0; l.u = Date.now() + 300000; }
  localStorage.setItem(LK + id, JSON.stringify(l)); return l.u > Date.now() ? 'locked' : 'bad';
}

/* ---------------- Helpers de UI ---------------- */
const initials = n => n.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const stkWords = (t, cls) => t.split(' ').map(w => `<span class="stk ${cls || ''}" data-t="${esc(w)}">${esc(w)}</span>`).join(' ');
const go = id => { document.querySelectorAll('.screen').forEach(s => s.classList.remove('on')); $('#' + id).classList.add('on'); S.screen = id; if (id !== 's-res') clearTimeout(rt); bump(); };
const stats = e => R.statsFor(e, S.marks, CTX, today());
const quoteOfDay = () => window.Quotes.ofDay(R.dayNum(today()), S.quotes);
const quoteHTML = () => { const [t, a] = quoteOfDay(); return `<div class="quote"><div class="eb">Frase del día</div><p>“${esc(t)}”</p><cite>— ${esc(a)}</cite></div>`; };
const fmtMin = m => (m >= 60 ? Math.floor(m / 60) + ' h ' : '') + (m % 60) + ' min';
const hatSVG = '<svg class="hat" viewBox="0 0 34 44"><path d="M17 5 L4 34 Q17 43 30 34 Z" fill="#6FB7DA" stroke="#14222A" stroke-width="2" stroke-linejoin="round"/><path d="M10.5 22 L23.5 18 M7.5 30 L26.5 24.5" stroke="#F5F8F7" stroke-width="3"/><circle cx="17" cy="4.5" r="3.8" fill="#8DD3A2" stroke="#14222A" stroke-width="2"/></svg>';

const BDAY_PHRASES = [
  'Que este nuevo año de vida te traiga más viajes, más historias y más sueños cumplidos.',
  'Hoy el equipo entero celebra que existes. ¡Disfruta tu día!',
  'Un año más de vida es un año más de aventuras. ¡A brillar!',
  'Que todo lo que sueñas encuentre su camino este año. ¡Feliz vuelta al sol!',
  'Gracias por ser parte de Pelican. Hoy te toca a ti recibir todo el cariño.',
  'Que este año te lleve tan lejos como tú quieras volar.',
  'Hoy no hay pendiente que te quite la sonrisa. ¡Feliz cumple!',
  'Los mejores viajes empiezan con un año nuevo de vida. ¡A disfrutarlo!',
  'Cada año suma una historia nueva. ¡Que la de este año sea inolvidable!',
  'Eres parte de lo que hace especial a este equipo. ¡Felicidades!'
];
const starPts = (cx, cy, r) => { let p = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .382 : r; p += (cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1) + ' '; } return p.trim(); };
const flagUS = () => { const sh = 100 / 13; let s = '<svg class="usflag" viewBox="0 0 190 100" aria-hidden="true">'; for (let i = 0; i < 13; i++) s += `<rect y="${(i * sh).toFixed(2)}" width="190" height="${(sh + .05).toFixed(2)}" fill="${i % 2 ? '#F5F8F7' : '#B22234'}"/>`; s += `<rect width="76" height="${(sh * 7).toFixed(2)}" fill="#3C3B6E"/>`; for (let r = 0; r < 9; r++) { const n = r % 2 ? 5 : 6; for (let c = 0; c < n; c++) { const x = r % 2 ? 12.6 + c * 12.6 : 6.3 + c * 12.6; s += `<polygon points="${starPts(x, 4.2 + r * 5.6, 2.5)}" fill="#F5F8F7"/>`; } } return s + '</svg>'; };
const fiestaCard = name => `<div class="fiesta"><div class="flagwrap">${flagUS()}</div><div class="fiesta-t"><b>¡Prepara las maletas, ${esc(name)}!</b><span>La familia Pelican está feliz de verte cumplir este sueño.</span></div></div>`;
const isBday = (e, date) => !!(e && e.bday && e.bday === String(date).slice(5));
const bdayCard = date => `<div class="quote bdcard"><div class="eb">🎂 ¡Feliz cumpleaños!</div><p>“${esc(BDAY_PHRASES[R.dayNum(date) % BDAY_PHRASES.length])}”</p><cite>— Tu equipo Pelican</cite></div>`;
function garlandHTML(word, colors) {
  const L = (word || 'FELICIDADES').split(''), W = 440, y0 = -8, sag = 34, cols = colors || ['#6FB7DA', '#8DD3A2', '#E8C766'];
  const bz = (t, a, b, c) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
  const flags = L.map((ch, i) => {
    const t = .05 + i * (.9 / (L.length - 1)), x = bz(t, 0, W / 2, W), y = bz(t, y0, y0 + sag * 2, y0);
    const dx = 2 * (1 - t) * (W / 2) + 2 * t * (W / 2), dy = 2 * (1 - t) * (sag * 2) + 2 * t * (-sag * 2), ang = Math.atan2(dy, dx) * 180 / Math.PI;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"><g class="gsw" style="animation-delay:${(i * -.35).toFixed(2)}s"><path d="M-16.5 0H16.5V36L0 47L-16.5 36Z" fill="${cols[i % 3]}" stroke="#14222A" stroke-width="2" stroke-linejoin="round"/><circle cx="0" cy="6" r="2" fill="#14222A"/><text x="0" y="31" text-anchor="middle" font-family="Anton,Impact,sans-serif" font-size="23" fill="#14222A">${ch}</text></g></g>`;
  }).join('');
  return `<svg class="garland" viewBox="0 -14 ${W} 100" aria-hidden="true"><path d="M0 ${y0}Q${W / 2} ${y0 + sag * 2} ${W} ${y0}" fill="none" stroke="#F5F8F7" stroke-opacity=".75" stroke-width="2.5"/>${flags}</svg>`;
}

let idleT = null;
function bump() {
  clearTimeout(idleT);
  if (['s-pin', 's-act', 's-check', 's-cam', 's-rank'].includes(S.screen)) idleT = setTimeout(() => { stopCam(); S.flow = null; home(); }, 90000);
}
document.addEventListener('pointerdown', bump);
document.addEventListener('contextmenu', e => e.preventDefault());

function modal({ title, text, pose, buttons }) {
  const m = $('#modal');
  m.innerHTML = `<div class="mbox">${pose ? `<img src="assets/jay-${pose}.webp" alt="">` : ''}<h2 class="stk-wrap" style="font-size:34px">${stkWords(title)}</h2><p style="font-weight:600;font-size:17px">${esc(text)}</p>
    <div class="row" id="mb"></div></div>`;
  buttons.forEach(b => { const el = document.createElement('button'); el.className = 'btn ' + (b.cls || ''); el.textContent = b.label; el.onclick = () => { m.classList.remove('on'); b.fn && b.fn(); }; $('#mb').appendChild(el); });
  m.classList.add('on');
}

/* ---------------- HOME ---------------- */
function jarSVG(total) {
  const n = Math.min(Math.floor(total), 28); let coins = '';
  for (let i = 0; i < n; i++) { const row = Math.floor(i / 4), col = i % 4, x = 31 + col * 14 + (row % 2) * 7, y = 112 - row * 10;
    coins += `<circle cx="${x}" cy="${y}" r="8" fill="#8DD3A2" stroke="#14222A" stroke-width="2"/><text x="${x}" y="${y + 3.5}" font-size="10" font-weight="800" text-anchor="middle" fill="#14222A" font-family="Poppins">$</text>`; }
  return `<svg viewBox="0 0 104 128"><rect x="24" y="2" width="56" height="13" rx="6" fill="#C9EAD3" stroke="#14222A" stroke-width="2"/>
  <path d="M20 17h64v9c0 8 8 10 8 22v64a12 12 0 0 1-12 12H24a12 12 0 0 1-12-12V48c0-12 8-14 8-22z" fill="rgba(255,255,255,.08)" stroke="#F5F8F7" stroke-width="3.5"/>${coins}
  <g class="coin-fall"><circle cx="52" cy="40" r="8" fill="#8DD3A2" stroke="#14222A" stroke-width="2"/><text x="52" y="43.5" font-size="10" font-weight="800" text-anchor="middle" fill="#14222A" font-family="Poppins">$</text></g></svg>`;
}
function weekBirthdays() {
  const wk = R.weekStart(today()), days = []; for (let i = 0; i < 7; i++) days.push(R.addDays(wk, i));
  return TEAM.filter(e => e.bday && days.some(d => d.slice(5) === e.bday));
}
function home() {
  S.flow = null;
  const d = today(), team = TEAM.map(e => ({ e, st: stats(e) }));
  const pend = S.marks.filter(m => m.fine > 0 && !m.paid && (S.jar === null || !m.synced)).reduce((s, m) => s + m.fine, 0), jar = DEMO ? pend : (S.jar || 0), por = DEMO ? 0 : (S.porCobrar || 0) + S.marks.filter(m => m.fine > 0 && !m.paid && !m.synced).reduce((s, m) => s + m.fine, 0);
  const top = team.filter(x => !x.e.boss && x.st.weekPts > 0).sort((a, b) => b.st.weekPts - a.st.weekPts).slice(0, 3);
  const tp = R.teamPunctuality(TEAM, S.marks, d.slice(0, 7)), pct = Math.round(tp.pct * 100);
  const bd = weekBirthdays(), bdIds = bd.map(e => e.id), bdToday = TEAM.some(e => isBday(e, d));
  const tiles = team.map(({ e, st }) => {
    const inM = st.today.in, late = inM && inM.late;
    let label = '', cls = 's-' + st.status;
    if (st.status === 'pending') { const xe = R.extraDay(d, CTX, e), sd = R.schedFor(e, d) || (xe ? [xe.from, xe.to] : null), pg = (S.outs[d + '|' + e.id] || []).filter(o => o.est === 'aprobado' && !o.back && sd && R.toMin(o.from) <= R.toMin(sd[0])).pop(); label = e.boss ? 'Dirección' : pg ? 'Permiso hasta ' + pg.to : R.fiesta(e, d) ? 'Cita consular · llega libre' : R.openDay(e, d) && R.quitoDay(d) ? 'Viva Quito · llega libre' : R.openDay(e, d) && R.freeDay(d) ? 'Desayuno navideño · llega libre' : R.passDay(e, d) ? 'Libre hoy · marca cuando quieras' : R.holidayOpen(d, CTX, e) ? 'Feriado · opcional' : R.openDay(e, d) ? 'Fuera de base · llega libre' : 'Entra ' + (sd ? sd[0] : ''); }
    else if (st.status === 'working') { label = late ? `Tarde · ${R.hm(inM.ts)}` : `✓ ${R.hm(inM.ts)}`; if (late) cls = 's-late'; }
    else if (st.status === 'lunch') label = 'En almuerzo';
    else if (st.status === 'done') label = 'Salió ' + R.hm(st.today.out.ts);
    else if (st.status === 'off') label = 'Libre hoy';
    else if (st.status === 'permit') label = 'Permiso';
    const og = (S.outs[d + '|' + e.id] || [])[0]; if (og && (st.status === 'working' || st.status === 'lunch')) label = og.back ? label : `Fuera de base ${og.from}`;
    return `<button class="tile ${cls}" data-id="${e.id}">${st.streak > 0 ? `<span class="fl"><svg><use href="#i-flame"/></svg>${st.streak}</span>` : ''}${comodinOf(e) ? `<span class="fl" style="left:10px;right:auto" title="Comodín">${coinSVG}</span>` : ''}
      <div class="av">${bdIds.includes(e.id) || R.newYearDay(d) ? hatSVG : ''}${avImg(e)}</div><div class="nm">${esc(e.name)}</div><div class="tp">${esc(e.type)}</div><div class="stt">${esc(label)}</div></button>`;
  }).join('') + PAUSED.map(e => `<button class="tile s-paused" data-id="${e.id}"><div class="av">${avImg(e)}</div><div class="nm">${esc(e.name)}</div><div class="tp">${esc(e.type)}</div><div class="stt">${esc(R.pausedOf(e.id).toUpperCase())} 📚</div></button>`).join('');
  $('#s-home').innerHTML = `
  <div class="top">${bdToday ? garlandHTML() : R.newYearDay(d) ? garlandHTML('FELIZ2027', ['#E8C766', '#6FB7DA', '#C9605A']) : R.quitoDay(d) ? garlandHTML('VIVAQUITO', ['#C9605A', '#E8C766', '#6FB7DA']) : ''}<div class="logo"><img src="assets/logo.png" alt="Pelican"></div><span class="office">${OFFICE}</span><small class="ver">v41</small><div class="net" id="net"><i></i><span></span></div><button class="fsb" id="fsb" type="button">⛶ Pantalla completa</button></div>
  <div class="home">
    <div class="col">
      <div><div class="clock"><span id="ck">--:--</span><small id="sc"></small></div><div class="date" id="dt"></div></div>
      <div class="banner" id="bn"></div>
      ${R.dow(d) === 5 ? '<div class="banner fri">Hoy es viernes de almuerzo con el Team</div>' : ''}
      ${R.welcome(d) ? `<div class="banner wel">💙 ${esc(R.welcome(d))}</div>` : ''}
      ${quoteHTML()}
      <div class="panel jar">${jarSVG(jar)}<div><h3 style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;font-weight:800;color:var(--g1)">Tarro de multas</h3><div class="amt">$${jar}</div><div class="lbl">En el tarro (ya cobrado)</div>${por > 0 ? `<div class="lbl" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line,rgba(0,0,0,.12));font-size:15px;font-weight:800;color:var(--g2,var(--g1))">Falta por cobrar: $${por}</div>` : ''}</div></div>
    </div>
    <div class="mid${R.quitoDay(d) || R.newYearDay(d) ? ' hasq' : ''}">
      <h2 class="h2">¿Quién <em>llegó</em>? Toca tu nombre</h2>
      <div class="lunches" id="lunches"></div>
      <div class="grid">${tiles}</div>
      ${R.newYearDay(d) ? newYearBanner() : R.quitoDay(d) ? quitoBanner() : ''}
    </div>
    <div class="col col-r">
      <div class="panel top3"><h3>Top de la semana</h3>${top.length ? `<ol>${top.map((x, i) => `<li><span>${i + 1}. ${esc(x.e.name)}</span><span>${x.st.weekPts} pts</span></li>`).join('')}</ol>` : '<div class="empty">Aún sin puntos esta semana</div>'}</div>
      <button class="btn blue" id="rkbtn" type="button">Mi rango y premios</button>
      <div class="panel goal"><h3>Pizza Day del equipo</h3><div class="bar"><i class="${pct >= CFG.TEAM_GOAL * 100 ? '' : 'low'}" style="width:${tp.total ? pct : 0}%"></i><u style="left:${CFG.TEAM_GOAL * 100}%"></u><em class="gm" style="left:${CFG.TEAM_GOAL * 100}%">Meta ${CFG.TEAM_GOAL * 100}% 🍕</em></div>
        <p>${tp.total ? `El equipo va <b>${pct}%</b> de puntualidad este mes (${tp.ok} de ${tp.total} llegadas a tiempo). Meta: ${CFG.TEAM_GOAL * 100}% 🍕` : 'Empieza el mes: ¡a llegar a tiempo todos!'}</p></div>
      ${bd.length ? `<div class="panel"><h3>Cumpleaños de la semana</h3>${bd.map(e => `<div class="bday">${esc(e.name)} · ${e.bday.split('-').reverse().join('/')}${isBday(e, d) ? ' 🎂 ¡hoy!' : ''}</div>`).join('')}</div>` : ''}
      <img class="jaycol" src="assets/jay-wave.webp" alt="">
    </div>
  </div>`;
  $('#rkbtn').onclick = rankScreen;
  document.querySelectorAll('.tile').forEach(b => b.onclick = () => { const p = PAUSED.find(x => x.id === b.dataset.id); if (p) return modal({ title: R.pausedOf(p.id), text: `${p.name} está en ${R.pausedOf(p.id).toLowerCase()}: por ahora no necesita timbrar. ¡Mucho éxito!`, pose: 'cheer', buttons: [{ label: 'Listo' }] }); tapPerson(TEAM.find(x => x.id === b.dataset.id)); });
  go('s-home'); tick();
}

let NEED_RELOAD = false;
function tick() {
  if (S.screen !== 's-home') return;
  if (NEED_RELOAD && !$('#modal').classList.contains('on') && !DEMO) { location.reload(); return; }
  const now = T.now(), d = today(), min = R.minOfDay(now);
  $('#ck').textContent = R.hm(now); $('#sc').textContent = R.hms(now).slice(6);
  $('#dt').textContent = new Intl.DateTimeFormat('es-EC', { timeZone: TZ_NAME, weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const b = $('#bn'), ex = R.extraDay(d, CTX), dw = R.dow(d);
  if (ex && (dw === 0 || dw === 6 || CTX.holidays[d])) { b.className = 'banner extra'; b.textContent = `Jornada especial hoy: ${ex.from} a ${ex.to}` + (ex.who ? ' · ' + ex.who.map(id => (TEAM.find(x => x.id === id) || {}).name).filter(Boolean).join(', ') : ''); }
  else if (dw === 0 || dw === 6) { b.className = 'banner'; b.textContent = 'Hoy no es día laborable. ¡Descansa!'; }
  else if (min < R.toMin(CFG.START)) { const l = R.toMin(CFG.START) - min; b.className = 'banner ok'; b.textContent = (l <= 10 ? `¡Faltan ${l} min! Sentado y listo a las ${CFG.START}` : `Faltan ${l} min para las ${CFG.START}`) + (R.halfEnd(d) ? ` · hoy es medio día, salida a las ${R.halfEnd(d)}` : ''); }
  else if (min < 12 * 60) { const li = R.lateInfo(CFG.START, min); b.className = 'banner late'; b.textContent = li.fine ? `Ya pasaron las ${CFG.START} · registrar ahora = multa de $${li.fine}` : `Son las ${CFG.START} en punto. ¡Registra ya!`; }
  else if (R.exitFree(d) && min < R.toMin(CFG.END)) { b.className = 'banner ok'; b.textContent = 'Hoy la salida es libre: marca cuando te vayas'; }
  else if (min < R.toMin(R.halfEnd(d) || CFG.END)) { const fin = R.halfEnd(d) || CFG.END, l = R.toMin(fin) - min; b.className = 'banner ok'; b.textContent = `Salida a las ${fin} · faltan ${fmtMin(l)}`; }
  else { b.className = 'banner ok'; b.textContent = 'Jornada terminada. ¡Gracias por el día!'; }
  renderLunches(now); renderNet();
}

function renderLunches(now) {
  const cards = TEAM.map(e => ({ e, st: stats(e) })).filter(x => x.st.status === 'lunch').map(({ e, st }) => {
    const left = CFG.LUNCH_MIN * 60 - Math.floor((now - st.today.lunch_out.ts) / 1000), over = left < 0, a = Math.abs(left);
    const C = 2 * Math.PI * 38, off = over ? 0 : C * (1 - left / (CFG.LUNCH_MIN * 60));
    const cls = over ? 'over' : left <= 300 ? 'low' : '';
    const sub = over ? `Te pasaste ${Math.ceil(a / 60)} min` : `Regresa antes de las ${R.hm(st.today.lunch_out.ts + CFG.LUNCH_MIN * 60000)}`;
    return `<div class="lcard ${cls}"><div class="ring"><svg viewBox="0 0 86 86"><circle class="bg" cx="43" cy="43" r="38"/><circle class="fg" cx="43" cy="43" r="38" stroke-dasharray="${C}" stroke-dashoffset="${off}"/></svg>
      <b>${over ? '+' : ''}${R.pad(Math.floor(a / 60))}:${R.pad(a % 60)}</b></div><div><div class="nm">${esc(e.name)}</div><div class="sub">${sub}</div></div></div>`;
  });
  $('#lunches').innerHTML = cards.join('');
}

function renderNet() {
  const n = $('#net'); if (!n) return;
  const pend = S.marks.filter(m => !m.synced).length, on = navigator.onLine;
  n.className = 'net' + (on ? '' : ' off');
  n.querySelector('span').textContent = !on ? `Sin internet · se guarda en la tablet${pend ? ` (${pend})` : ''}` : (DEMO ? 'Modo demo' : (pend ? `Sincronizando ${pend}…` : 'En línea'));
}

/* ---------------- Tocar una persona ---------------- */
function tapPerson(e) {
  const st = stats(e);
  if (st.status === 'done') return modal({ title: 'Jornada cerrada', text: `${e.name}, ya registraste tu salida de hoy. ¡Hasta mañana!`, pose: 'wave', buttons: [{ label: 'Listo' }] });
  if (st.status === 'off' && !e.boss) return modal({ title: 'Libre hoy', text: `${e.name}, hoy no tienes jornada programada.`, pose: 'side', buttons: [{ label: 'Listo' }] });
  if (st.status === 'permit') return modal({ title: 'Permiso aprobado', text: `${e.name}, hoy tienes un permiso aprobado. No hace falta registrar.`, pose: 'thumbs', buttons: [{ label: 'Listo' }] });
  S.flow = { emp: e };
  askPin({ id: e.id, name: e.name, title: 'Ingresa tu PIN', onOk: () => chooseAction(e, st) });
}

function bossScreen() {
  const h = R.minOfDay(T.now()), g = h < 720 ? '¡Buen día, jefe!' : h < 1080 ? '¡Buenas tardes, jefe!' : '¡Buenas noches, jefe!';
  $('#s-res').innerHTML = `<div class="res"><div class="main"><div class="hero"><div class="eb">Dirección · sin registro</div><div class="stk-wrap">${stkWords(g.slice(0, -1), '')}<span class="stk g" data-t="Elián!">Elián!</span></div>
    <p>Que tengas una excelente jornada.</p></div>${quoteHTML()}<div class="actions"><button class="btn" id="done">Gracias, Jay</button></div></div>
    <img class="jay" src="assets/jay-open.webp" alt=""></div>`;
  $('#done').onclick = home; go('s-res'); autoHome();
}

const comodinOf = e => (S.premios || []).find(p => p.emp === e.id && p.tipo === 'comodin' && p.est === 'disponible' && (!p.vence || p.vence >= today())) || null;
const premioOf = e => (S.premios || []).filter(p => p.emp === e.id && p.tipo !== 'comodin' && (p.est === 'ganado' || p.est === 'reclamado'))[0] || null;
const coinSVG = '<svg viewBox="0 0 24 24" width="20" height="20" style="vertical-align:-4px"><circle cx="12" cy="12" r="10" fill="#E8C766"/><circle cx="12" cy="12" r="7.2" fill="none" stroke="#B8923A" stroke-width="1.6"/><path d="M12 7.5v9M9.6 10c0-1 1-1.6 2.4-1.6s2.4.6 2.4 1.6-1 1.4-2.4 1.7-2.4.7-2.4 1.8 1 1.6 2.4 1.6 2.4-.6 2.4-1.6" fill="none" stroke="#8A6A22" stroke-width="1.3" stroke-linecap="round"/></svg>';
function claimPremio(p, e) {
  askPin({ id: e.id, name: e.name, title: 'Confirma con tu PIN para reclamar', onOk: async () => {
    try {
      if (!DEMO) { if (!navigator.onLine) throw new Error('offline'); const r = await api({ action: 'premio_reclamar', t: localStorage.getItem('pel_dev') || '', p: { id: p.id, emp: e.id } }); if (!r.ok) throw new Error(r.error); }
      p.est = 'reclamado'; modal({ title: '¡Premio reclamado!', text: 'Administración te va a contactar para entregártelo.', pose: 'cheer', buttons: [{ label: 'Listo', cls: 'blue', fn: rankScreen }] });
    } catch (x) { modal({ title: 'No se pudo reclamar', text: 'Necesitas internet. Inténtalo otra vez en unos minutos.', pose: 'think', buttons: [{ label: 'Entendido', cls: 'ghost', fn: rankScreen }] }); }
  } });
}
async function useComodin(m, com) {
  const b = $('#usecom'); b.disabled = true; b.textContent = 'Aplicando…';
  try {
    if (!DEMO) {
      await syncOutbox(); if (!m.synced) throw new Error('sync');
      const r = await api({ action: 'comodin_usar', t: localStorage.getItem('pel_dev') || '', p: { id: com.id, emp: m.emp, date: m.date } }); if (!r.ok) throw new Error(r.error);
    }
    const fine = m.fine; m.fine = 0; m.comodin = true; await dbPut(m); com.est = 'usado'; if (m.synced) S.porCobrar = Math.max(0, (S.porCobrar || 0) - fine);
    modal({ title: 'Comodín usado', text: `Tu multa de $${fine} fue perdonada. Administración recibió el aviso.`, pose: 'cheer', buttons: [{ label: 'Listo', cls: 'blue', fn: home }] });
  } catch (x) {
    b.disabled = false; b.textContent = 'Usar mi comodín';
    modal({ title: 'No se pudo aplicar', text: 'Necesitas internet y que tu entrada ya esté guardada. Espera unos segundos e inténtalo de nuevo.', pose: 'think', buttons: [{ label: 'Entendido', cls: 'ghost', fn: () => go('s-res') }] });
  }
}

/* Comodín sobre una multa anterior (no solo el día que llegas tarde) */
const pastFines = e => S.marks.filter(m => m.emp === e.id && m.type === 'in' && m.fine > 0 && m.synced && !m.comodin && !m.paid).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
function comodinPast(e) {
  const com = comodinOf(e), fines = pastFines(e);
  if (!com || !fines.length) return rankScreen();
  askPin({ id: e.id, name: e.name, title: 'Confirma con tu PIN para usar tu comodín', onOk: () => modal({ title: '¿Qué multa perdonamos?', text: 'Elige una. El comodín se usa una sola vez.', pose: 'think',
    buttons: fines.map(m => ({ label: `${m.date} · $${m.fine}`, cls: 'blue', fn: () => applyComodinPast(e, com, m) })).concat([{ label: 'Cancelar', cls: 'ghost', fn: rankScreen }]) }) });
}
async function applyComodinPast(e, com, m) {
  try {
    if (!DEMO) {
      if (!navigator.onLine) throw new Error('offline');
      const r = await api({ action: 'comodin_usar', t: localStorage.getItem('pel_dev') || '', p: { id: com.id, emp: e.id, date: m.date } });
      if (!r.ok) {
        if (r.error === 'sinmulta') { m.fine = 0; await dbPut(m); modal({ title: 'Esa multa ya está en $0', text: 'Ya estaba perdonada. Tu comodín sigue disponible.', pose: 'cheer', buttons: [{ label: 'Listo', cls: 'blue', fn: rankScreen }] }); return; }
        throw new Error(r.error);
      }
    }
    const fine = m.fine; m.fine = 0; m.comodin = true; await dbPut(m); com.est = 'usado'; S.porCobrar = Math.max(0, (S.porCobrar || 0) - fine);
    modal({ title: 'Comodín usado', text: `Tu multa de $${fine} del ${m.date} fue perdonada. Administración recibió el aviso.`, pose: 'cheer', buttons: [{ label: 'Listo', cls: 'blue', fn: rankScreen }] });
  } catch (x) { modal({ title: 'No se pudo aplicar', text: 'Necesitas internet. Inténtalo otra vez en unos minutos.', pose: 'think', buttons: [{ label: 'Entendido', cls: 'ghost', fn: rankScreen }] }); }
}

/* ---------------- Fiestas de Quito: pantalla festiva de todo el dia ---------------- */
function quitoSVG() {
  const houses = [];
  const xs = [196, 226, 258, 292, 352, 388, 418, 520, 552, 586, 616];
  xs.forEach((x, i) => { const w = 28 + (i % 3) * 3, h = 34 + ((i * 7) % 5) * 6, y = 200 - h;
    houses.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${i % 2 ? '#2A3F5E' : '#23364F'}"/><path d="M${x - 3} ${y} L${x + w / 2} ${y - 11} L${x + w + 3} ${y}Z" fill="#B4524A"/><rect x="${x + 6}" y="${y + 9}" width="5" height="7" rx="1" fill="#EBC77A" opacity=".9"/><rect x="${x + w - 11}" y="${y + 9}" width="5" height="7" rx="1" fill="#EBC77A" opacity=".7"/>`); });
  const stars = [[40, 24], [96, 46], [180, 18], [260, 40], [380, 20], [560, 30], [610, 56], [330, 60]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.2 : 1.8}" fill="#fff" opacity=".7" class="qstar" style="animation-delay:${(i * -.6).toFixed(1)}s"/>`).join('');
  return `<svg class="qsky" viewBox="0 0 640 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><radialGradient id="qsun" cx="50%" cy="100%" r="60%"><stop offset="0" stop-color="#F6D98A" stop-opacity=".9"/><stop offset="1" stop-color="#F6D98A" stop-opacity="0"/></radialGradient></defs>
    ${stars}<ellipse cx="330" cy="200" rx="260" ry="120" fill="url(#qsun)"/>
    <path d="M0 150 L58 114 L108 132 L192 80 L252 120 L332 94 L420 132 L500 102 L580 130 L640 112 V200 H0Z" fill="#3B5079" opacity=".92"/>
    <path d="M0 200 C46 136 160 136 206 200Z" fill="#1B2D44"/>
    <g fill="#EBC77A"><circle cx="106" cy="131" r="3.2"/><path d="M106 134.5 L99.5 152 H112.5Z"/><path d="M100 139 L90 133 L99 149Z M112 139 L122 133 L113 149Z"/></g>
    <g fill="#16273A"><rect x="326" y="150" width="30" height="50"/><ellipse cx="341" cy="150" rx="15" ry="13"/><rect x="340" y="128" width="2" height="9"/><rect x="337" y="131" width="8" height="2"/></g>
    ${houses.join('')}
    <g fill="#14222A"><rect x="452" y="150" width="76" height="50"/><rect x="446" y="112" width="16" height="88"/><rect x="518" y="112" width="16" height="88"/><path d="M446 112 L454 78 L462 112Z M518 112 L526 78 L534 112Z"/><rect x="474" y="130" width="32" height="22"/><path d="M474 130 L490 98 L506 130Z"/></g>
    <circle cx="490" cy="164" r="5" fill="#EBC77A"/><rect x="460" y="168" width="4" height="9" rx="2" fill="#EBC77A" opacity=".8"/><rect x="516" y="168" width="4" height="9" rx="2" fill="#EBC77A" opacity=".8"/>
  </svg>`;
}
function quitoBanner() {
  const cols = ['#C9605A', '#E8C766', '#6FB7DA', '#F5F8F7'], W = 600, n = 15;
  const fl = Array.from({ length: n }, (_, i) => { const t = (i + .5) / n, x = t * W, y = 6 + Math.sin(t * Math.PI) * 14;
    return `<path class="qfl" style="animation-delay:${(i * -.3).toFixed(1)}s;transform-origin:${x.toFixed(0)}px ${y.toFixed(0)}px" d="M${(x - 9).toFixed(1)} ${y.toFixed(1)}H${(x + 9).toFixed(1)}L${x.toFixed(1)} ${(y + 20).toFixed(1)}Z" fill="${cols[i % 4]}"/>`; }).join('');
  const cf = Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 6.4 + 3) % 100}%;background:${cols[i % 4]};animation-delay:${(-i * .9).toFixed(1)}s;animation-duration:${(6 + (i % 5)).toFixed(0)}s"></i>`).join('');
  return `<div class="quito" role="img" aria-label="Viva Quito, fiestas de Quito">${quitoSVG()}
    <svg class="qbunt" viewBox="0 0 ${W} 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q${W / 2} 34 ${W} 6" fill="none" stroke="#F5F8F7" stroke-opacity=".7" stroke-width="1.6"/>${fl}</svg>
    <div class="qconf" aria-hidden="true">${cf}</div>
    <div class="qtxt"><span class="qeb">${esc(CFG.QUITO[today()] || 'Fiestas de Quito')}</span><b>¡Viva Quito!</b><span class="qsub">Hoy la salida es libre: marca cuando te vayas</span></div></div>`;
}

/* ---------------- Año nuevo: fuegos artificiales, guirnalda y confeti todo el dia ---------------- */
function nySVG() {
  const cols = ['#F6DE9A', '#8FD0EE', '#E58F86', '#BFEBC0'];
  const burst = (cx, cy, rad, c, delay, n) => { const rays = Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, x1 = Math.cos(t) * rad * .32, y1 = Math.sin(t) * rad * .32, x2 = Math.cos(t) * rad, y2 = Math.sin(t) * rad;
    return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/><circle cx="${(x2 * 1.12).toFixed(1)}" cy="${(y2 * 1.12).toFixed(1)}" r="1.8" stroke="none"/>`; }).join('');
    return `<g transform="translate(${cx} ${cy})" stroke="${c}" fill="${c}" stroke-width="2.2" stroke-linecap="round"><g class="nyb" style="transform-origin:0 0;animation-delay:${delay}s">${rays}</g></g>`; };
  const stars = [[30, 26], [118, 52], [214, 20], [300, 64], [410, 22], [500, 48], [600, 24], [352, 98]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.2 : 1.9}" fill="#fff" class="qstar" style="animation-delay:${(i * -.6).toFixed(1)}s"/>`).join('');
  const city = Array.from({ length: 24 }, (_, i) => { const w = 22 + (i * 7) % 14, h = 24 + (i * 13) % 40, x = i * 27 - 4;
    return `<rect x="${x}" y="${200 - h}" width="${w}" height="${h}" fill="${i % 2 ? '#1B2A4A' : '#223560'}"/><rect x="${x + 5}" y="${200 - h + 7}" width="4" height="5" rx="1" fill="#EBC77A" opacity="${(.45 + (i % 3) * .2).toFixed(2)}"/><rect x="${x + w - 10}" y="${200 - h + 16}" width="4" height="5" rx="1" fill="#EBC77A" opacity=".5"/>`; }).join('');
  return `<svg class="qsky" viewBox="0 0 640 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${stars}
    ${burst(205, 74, 44, cols[0], 0, 14)}${burst(438, 68, 50, cols[1], -1.7, 16)}${burst(322, 40, 30, cols[2], -3.1, 12)}${burst(262, 128, 28, cols[3], -4.4, 12)}${burst(392, 126, 30, cols[0], -2.3, 12)}
    ${city}</svg>`;
}
function newYearBanner() {
  const cols = ['#E8C766', '#6FB7DA', '#C9605A', '#F5F8F7'], W = 600, n = 15;
  const fl = Array.from({ length: n }, (_, i) => { const t = (i + .5) / n, x = t * W, y = 6 + Math.sin(t * Math.PI) * 14;
    return `<path class="qfl" style="animation-delay:${(i * -.3).toFixed(1)}s;transform-origin:${x.toFixed(0)}px ${y.toFixed(0)}px" d="M${(x - 9).toFixed(1)} ${y.toFixed(1)}H${(x + 9).toFixed(1)}L${x.toFixed(1)} ${(y + 20).toFixed(1)}Z" fill="${cols[i % 4]}"/>`; }).join('');
  const cf = Array.from({ length: 22 }, (_, i) => `<i style="left:${(i * 4.7 + 2) % 100}%;background:${cols[i % 4]};animation-delay:${(-i * .8).toFixed(1)}s;animation-duration:${(5 + (i % 5)).toFixed(0)}s"></i>`).join('');
  return `<div class="quito ny" role="img" aria-label="Feliz 2027">${nySVG()}
    <svg class="qbunt" viewBox="0 0 ${W} 44" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q${W / 2} 34 ${W} 6" fill="none" stroke="#F5F8F7" stroke-opacity=".7" stroke-width="1.6"/>${fl}</svg>
    <div class="qconf" aria-hidden="true">${cf}</div>
    <div class="qtxt"><span class="qeb">Año nuevo</span><b>¡Feliz 2027!</b><span class="qsub">Nuevo año, nuevas metas: ¡vamos con todo, Team!</span></div></div>`;
}

/* ---------------- Rangos y premios del mes ---------------- */
function rankScreen() {
  const rows = TEAM.filter(e => !e.boss).map(e => ({ e, st: stats(e) })).sort((a, b) => b.st.rank.index - a.st.rank.index || b.st.monthPts - a.st.monthPts);
  const ladder = CFG.RANKS.map(r => `<div class="rk" style="margin-bottom:6px"><span>${esc(r.n)}</span><span>${r.prize ? esc(r.prize) : 'Sin premio todavía'}</span></div>`).join('');
  const list = rows.map(({ e, st }) => { const rk = st.rank;
    return `<div class="panel" style="margin-bottom:10px"><div class="rk"><span>${esc(e.name)} · ${esc(rk.name)}</span><span>${st.monthPts} pts este mes</span></div>
      <div class="bar2"><i style="width:${Math.round(rk.progress * 100)}%"></i></div>
      <p style="margin:8px 0 0;font-size:14px;font-weight:600;color:var(--g3)">${rk.next ? `Te faltan <b>${rk.next.need} pts</b> para ${esc(rk.next.name)}${rk.next.prize ? ' · premio: ' + esc(rk.next.prize) : ''}` : '¡Rango máximo!'}</p>
      ${comodinOf(e) ? `<p style="margin:8px 0 0;font-weight:800;color:#E8C766">${coinSVG} Tienes un comodín: úsalo cuando llegues tarde${pastFines(e).length ? ' o en una multa anterior' : ''}</p>${pastFines(e).length ? `<button class="btn blue" data-com="${esc(e.id)}" type="button" style="margin-top:8px">Usar mi comodín en una multa anterior</button>` : ''}` : ''}
      ${(() => { const p = premioOf(e); return p ? (p.est === 'ganado' ? `<div style="margin-top:10px"><b>Ganaste: ${esc(p.premio)}</b> (${esc(p.mes)}) · reclámalo antes del ${esc(p.vence)}<br><button class="btn blue" data-claim="${esc(e.id)}" type="button" style="margin-top:8px">Reclamar mi premio</button></div>` : `<p style="margin:10px 0 0;font-weight:800;color:var(--g1)">Premio reclamado: ${esc(p.premio)} · pendiente de entrega</p>`) : ''; })()}</div>`; }).join('');
  $('#s-rank').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div style="max-width:760px;width:100%;margin:0 auto;padding:8px 20px 28px">
      <h2 class="h2">Rangos y <em>premios</em> del mes</h2>
      <div class="panel" style="margin-bottom:14px"><h3>Premios por rango</h3>${ladder}<p style="margin:6px 0 0;font-size:13px;color:var(--g3);font-weight:600">Los puntos se ganan llegando a tiempo, antes de hora y con racha. El rango se reinicia cada mes.</p></div>
      ${list}
      <div style="text-align:center"><button class="btn ghost" id="rkback" type="button">Volver</button></div></div>`;
  document.querySelectorAll('[data-claim]').forEach(b => b.onclick = () => { const e = TEAM.find(x => x.id === b.dataset.claim); claimPremio(premioOf(e), e); });
  document.querySelectorAll('[data-com]').forEach(b => b.onclick = () => comodinPast(TEAM.find(x => x.id === b.dataset.com)));
  $('#rkback').onclick = home; go('s-rank');
}

/* ---------------- PIN ---------------- */
function askPin({ id, name, title, onOk }) {
  let pin = '', busy = false;
  const draw = () => [...document.querySelectorAll('#dots i')].forEach((d, i) => d.classList.toggle('f', i < pin.length));
  $('#s-pin').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div class="center"><div class="av">${avImg(TEAM.find(x => x.id === id) || { name })}</div><h2 class="stk-wrap" style="font-size:38px">${stkWords(name, 'g')}</h2>
    <p style="font-weight:600;color:var(--g3)">${esc(title)}</p><div class="dots" id="dots"><i></i><i></i><i></i><i></i></div><div class="msg" id="pm"></div>
    <div class="keys" id="keys"></div><button class="link" id="pc">Cancelar</button></div>`;
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].forEach(v => {
    const b = document.createElement('button'); b.className = 'key' + (v === '⌫' ? ' sm' : ''); b.textContent = v; if (!v) b.style.visibility = 'hidden';
    b.onclick = async () => {
      if (busy) return;
      if (v === '⌫') pin = pin.slice(0, -1); else if (v && pin.length < 4) pin += v;
      draw();
      if (pin.length === 4) {
        busy = true; const r = await checkPin(id, pin);
        if (r === 'ok') { busy = false; return onOk(); }
        $('#pm').textContent = r === 'locked' ? 'Demasiados intentos. Espera 5 minutos.' : 'PIN incorrecto. Intenta otra vez.';
        pin = ''; draw(); busy = false;
      }
    };
    $('#keys').appendChild(b);
  });
  $('#pc').onclick = home; go('s-pin');
}

/* Salida abierta de hoy (Fuera de base): empezó y todavía no marcó "De vuelta a base" */
function openOut(e) {
  const d = today(), og = (S.outs[d + '|' + e.id] || []).filter(o => !o.back && o.est !== 'negado').pop();
  return og && R.toMin(og.from) <= R.minOfDay(T.now()) ? og : null;
}

function chooseAction(e, st) {
  const opts = [];
  if (st.status === 'pending') opts.push(['in', 'Registrar mi entrada']);
  else if (st.status === 'lunch') opts.push(['lunch_in', 'Regresé del almuerzo']);
  else if (st.status === 'working') {
    if (openOut(e)) { opts.push(['back', 'De vuelta a base']); if (e.lunch && !st.today.lunch_out && st.today.in && R.toMin(openOut(e).to) <= R.minOfDay(T.now())) opts.push(['lunch_out', 'Salir a almuerzo']); opts.push(['out', 'Terminar mi jornada']); }
    else { if (e.lunch && !st.today.lunch_out) opts.push(['lunch_out', 'Salir a almuerzo']); opts.push(['out', 'Terminar mi jornada']); opts.push(['field', 'Fuera de base']); }
  }
  if (opts.length === 1) return begin(opts[0][0]);
  $('#s-act').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div class="center"><h2 class="stk-wrap" style="font-size:40px">${stkWords('¿Qué vas a', '')} ${stkWords('registrar?', 'g')}</h2><div class="big-actions" id="ba"></div><button class="link" id="ac">Cancelar</button></div>`;
  opts.forEach(([a, l]) => { const b = document.createElement('button'); b.className = 'btn' + (a === 'out' ? ' blue' : ''); b.textContent = l; b.onclick = () => begin(a); $('#ba').appendChild(b); });
  $('#ac').onclick = home; go('s-act');
}

/* ---------------- Flujo de cada marca ---------------- */
function begin(action) {
  const f = S.flow, e = f.emp; f.action = action;
  if (action === 'field') return fieldFlow();
  if (action === 'back') return backFlow();
  if (action !== 'out') return camera();
  const end = (R.extraDay(today(), CTX, e) && !R.schedFor(e, today())) ? R.extraDay(today(), CTX, e).to : (R.schedFor(e, today()) || [0, CFG.END])[1];
  if (!e.boss && !R.holidayOpen(today(), CTX, e) && !R.quitoDay(today()) && !R.freeDay(today()) && !R.exitFree(today()) && !R.passDay(e, today()) && R.minOfDay(T.now()) < R.toMin(end)) {
    return modal({ title: 'Todavía no es hora', text: `La salida es a las ${end}. No se puede salir antes sin autorización.`, pose: 'point',
      buttons: [{ label: 'Volver', cls: 'ghost', fn: home }, { label: 'Tengo autorización', cls: 'blue', fn: () => askPin({ id: 'boss', name: 'Administración', title: 'PIN de autorización', onOk: () => { f.early = true; checklist(); } }) }] });
  }
  checklist();
}

/* ---------------- Fuera de base / De vuelta a base ---------------- */
function fieldFlow() {
  const f = S.flow, e = f.emp, d = today(), sc = R.schedFor(e, d), from0 = R.hm(T.now()), to0 = sc ? sc[1] : CFG.END;
  let why = '';
  $('#s-act').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div class="center"><h2 class="stk-wrap" style="font-size:36px">${stkWords('¿A dónde', '')} ${stkWords('vas?', 'g')}</h2>
    <div class="big-actions" id="why"></div>
    <div class="fr"><label>Desde<input type="time" id="tf" value="${from0}"></label><label>Hasta (aprox.)<input type="time" id="tt" value="${to0}"></label></div>
    <p class="msg" id="fm" style="min-height:22px"></p>
    <div class="row"><button class="btn" id="fgo">Avisar a RRHH</button><button class="btn ghost" id="fpin">Aprobar ahora (PIN de Administración)</button></div><button class="link" id="fc">Cancelar</button></div>`;
  ['Universidad', 'Reunión o cliente', 'Otro trabajo externo'].forEach(w => {
    const b = document.createElement('button'); b.className = 'btn ghost'; b.textContent = w;
    b.onclick = () => { why = w; document.querySelectorAll('#why .btn').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); $('#fm').textContent = ''; };
    $('#why').appendChild(b);
  });
  $('#fc').onclick = home;
  const check = () => {
    const from = $('#tf').value, to = $('#tt').value, msg = t => { $('#fm').textContent = t; };
    if (!why) { msg('Elige a dónde vas.'); return null; }
    if (!/^\d\d:\d\d$/.test(from) || !/^\d\d:\d\d$/.test(to) || R.toMin(to) <= R.toMin(from)) { msg('Revisa las horas: "Hasta" debe ser después de "Desde".'); return null; }
    return { from, to };
  };
  const submit = async (approved, from, to) => {
    const id = `${e.id}|${d}|${from}|salida`;
    if (!DEMO) {
      if (!navigator.onLine) return modal({ title: 'Sin internet', text: 'Para avisar la salida la tablet necesita internet. Inténtalo de nuevo cuando vuelva la conexión.', pose: 'think', buttons: [{ label: 'Listo', fn: home }] });
      try { const r = await api({ action: 'outing', t: localStorage.getItem('pel_dev') || '', out: { emp: e.id, date: d, why, from, to, approved } }); if (!r.ok) throw new Error(r.error); }
      catch (x) { return modal({ title: 'No se pudo guardar', text: 'Revisa la conexión e inténtalo otra vez.', pose: 'think', buttons: [{ label: 'Listo', fn: home }] }); }
    }
    const k = d + '|' + e.id; (S.outs[k] = S.outs[k] || []).push({ id, why, from, to, est: approved ? 'aprobado' : 'pendiente', back: '' });
    modal(approved
      ? { title: 'Fuera de base', text: `${e.name}, quedó autorizado: ${why} de ${from} a ${to}. Tu jornada cuenta como cumplida. Cuando vuelvas, toca "De vuelta a base".`, pose: 'thumbs', buttons: [{ label: 'Listo', fn: home }] }
      : { title: 'Aviso enviado', text: `${e.name}, le avisamos a RRHH: ${why} de ${from} a ${to}. Queda pendiente de su aprobación. Cuando vuelvas, toca "De vuelta a base".`, pose: 'thumbs', buttons: [{ label: 'Listo', fn: home }] });
  };
  $('#fgo').onclick = () => { const t = check(); if (t) submit(false, t.from, t.to); };
  $('#fpin').onclick = () => { const t = check(); if (t) askPin({ id: 'boss', name: 'Administración', title: 'PIN de autorización', onOk: () => submit(true, t.from, t.to) }); };
  go('s-act');
}

async function backFlow() {
  const f = S.flow, e = f.emp, og = openOut(e), hm0 = R.hm(T.now());
  if (!og) return home();
  let hm = hm0;
  if (!DEMO) {
    if (!navigator.onLine) return modal({ title: 'Sin internet', text: 'Para marcar tu regreso la tablet necesita internet. Inténtalo de nuevo cuando vuelva la conexión.', pose: 'think', buttons: [{ label: 'Listo', fn: home }] });
    try { const r = await api({ action: 'outing_back', t: localStorage.getItem('pel_dev') || '', out: { id: og.id } }); if (!r.ok) throw new Error(r.error); hm = r.back || hm0; }
    catch (x) { return modal({ title: 'No se pudo guardar', text: 'Revisa la conexión e inténtalo otra vez.', pose: 'think', buttons: [{ label: 'Listo', fn: home }] }); }
  }
  og.back = hm;
  modal({ title: 'De vuelta a base', text: `¡Qué bueno que estás de vuelta, ${e.name}! Quedó registrado tu regreso a las ${hm}.`, pose: 'thumbs', buttons: [{ label: 'Listo', fn: home }] });
}

function checklist() {
  const f = S.flow, e = f.emp, closer = R.closerOfWeek(TEAM, today()), isCloser = closer && closer.id === e.id;
  f.isCloser = !!isCloser; const items = CFG.CHECKLIST.slice(); if (isCloser) items.push('__closer');
  const done = {};
  $('#s-check').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div class="center" style="width:min(640px,100%)"><h2 class="stk-wrap" style="font-size:42px">${stkWords('¿La oficina quedó', '')} ${stkWords('lista?', 'g')}</h2>
    <div class="check" id="ck2"></div><div class="row"><button class="btn ghost" id="kb">Cancelar</button><button class="btn" id="kn" disabled>Confirmar y continuar</button></div></div>`;
  items.forEach((it, i) => {
    const b = document.createElement('button'); b.className = 'chk' + (it === '__closer' ? ' closer' : '');
    b.innerHTML = `<span class="box"><svg><use href="#i-check"/></svg></span><span>${it === '__closer' ? 'Soy responsable de cierre esta semana: verifiqué que la oficina quedó cerrada y limpia' : esc(it)}</span>`;
    b.onclick = () => { done[i] = !done[i]; b.classList.toggle('on', !!done[i]); $('#kn').disabled = !items.every((_, k) => done[k]); };
    $('#ck2').appendChild(b);
  });
  $('#kb').onclick = home; $('#kn').onclick = () => { f.clean = true; camera(); }; go('s-check');
}

/* ---------------- Cámara con barra de datos ---------------- */
let stream = null;
function stopCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
async function camera() {
  const f = S.flow; f.photo = null;
  $('#s-cam').innerHTML = `<div class="top"><div class="logo"><img src="assets/logo.png" alt=""></div><span class="office">${OFFICE}</span></div>
    <div class="center" style="width:min(580px,100%)"><h2 class="stk-wrap" style="font-size:38px" id="ct">${stkWords('Mírame y', '')} ${stkWords('sonríe', 'g')}</h2>
    <div class="cam" id="cam"><video id="vid" autoplay playsinline muted></video><img class="shot" id="shot" alt=""><div class="cd" id="cd"></div></div>
    <div class="pre" id="pre"><img id="preimg" alt=""></div><div class="msg" id="cm"></div>
    <div class="daily"><p><b>💡 Dato curioso:</b> ${esc(window.Daily.fact(today()))}</p><p><b>🎵 Hoy suena:</b> ${esc(window.Daily.music(today()))}</p></div>
    <div class="row" id="cb"><button class="btn" id="snap">Tomar foto</button></div><button class="link" id="cc">Cancelar</button></div>`;
  $('#snap').onclick = snap; $('#cc').onclick = () => { stopCam(); home(); }; go('s-cam');
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false }); $('#vid').srcObject = stream; }
  catch (e) { $('#cm').textContent = 'No pude abrir la cámara. Permite el acceso a la cámara en la tablet.'; $('#snap').disabled = true; }
}
function drawBar(x, W, H, info) {
  const bh = Math.round(H * 0.15); x.fillStyle = 'rgba(20,34,42,.88)'; x.fillRect(0, H - bh, W, bh);
  const s = bh / 5.2; x.textBaseline = 'alphabetic';
  x.fillStyle = '#F5F8F7'; x.font = `800 ${s * 1.35}px Poppins, sans-serif`; x.fillText(`${info.label} · ${info.name}`, 14, H - bh + s * 2.1);
  x.font = `600 ${s}px Poppins, sans-serif`; x.fillStyle = '#C9EAD3'; x.fillText(`${info.date}  ${info.time}  (UTC-05)  ·  ${info.office}`, 14, H - bh + s * 3.5);
  x.fillStyle = info.verified ? '#8DD3A2' : '#6FB7DA'; x.fillText(info.verified ? 'HORA VERIFICADA' : 'HORA NO VERIFICADA (sin conexión)', 14, H - bh + s * 4.7);
}
async function snap() {
  $('#snap').disabled = true; const cd = $('#cd'); cd.style.display = 'grid';
  for (let n = 3; n >= 1; n--) { cd.textContent = n; await new Promise(r => setTimeout(r, 750)); }
  cd.style.display = 'none';
  const v = $('#vid'), W = 720, H = Math.round(W * (v.videoHeight || 3) / (v.videoWidth || 4)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.translate(W, 0); x.scale(-1, 1); x.drawImage(v, 0, 0, W, H); x.setTransform(1, 0, 0, 1, 0, 0);
  const f = S.flow, ts = T.now();
  drawBar(x, W, H, { label: TYPE_LABEL[f.action], name: f.emp.name, office: OFFICE, date: R.ymd(ts), time: R.hms(ts), verified: T.verified() });
  f.photo = c.toDataURL('image/jpeg', 0.72); f.photoTs = ts;
  $('#cam').style.display = 'none'; $('#pre').style.display = 'block'; $('#preimg').src = f.photo;
  $('#ct').innerHTML = stkWords('¿Quedó', '') + ' ' + stkWords('bien?', 'g');
  $('#cb').innerHTML = `<button class="btn ghost" id="redo">Repetir</button><button class="btn" id="send">Registrar</button>`;
  $('#redo').onclick = camera; $('#send').onclick = send;
}

/* ---------------- Guardar la marca ---------------- */
async function send() {
  const f = S.flow, e = f.emp; $('#send').disabled = true; $('#cm').style.color = 'var(--g3)'; $('#cm').textContent = 'Guardando…';
  const ts = T.now(), date = R.ymd(ts), before = stats(e).medals;
  const m = { id: `${e.id}|${date}|${f.action}`, emp: e.id, date, type: f.action, ts, verified: T.verified(), photo: f.photo, synced: false, office: OFFICE };
  const xd = R.extraDay(date, CTX, e), extra = xd && !R.isWorkday(e, date, CTX), pass = R.passDay(e, date), free = R.holidayOpen(date, CTX, e) || pass;
  if (f.action === 'in') { if (free) { m.extra = true; m.holiday = !pass; Object.assign(m, { late: false, lateMin: 0, fine: 0, pts: 0, bonus: 0, streak: 0, early: false }); } else if (extra) { m.extra = true; if (!e.boss) { const li = R.lateInfo(xd.from, R.minOfDay(ts)); Object.assign(m, { late: li.late, lateMin: li.lateMin, fine: li.fine, pts: 0, bonus: 0, streak: 0, early: false }); } } else if (e.boss || (e.nuevo && !S.marks.some(x => x.emp === e.id))) Object.assign(m, { late: false, lateMin: 0, fine: 0, pts: 0, bonus: 0, streak: 0, early: false, first: !e.boss }); else { const sc = R.scoreIn(e, S.marks, CTX, ts), og = (S.outs[date + '|' + e.id] || [])[0], sd = R.schedFor(e, date);
      if (og && sd && sc.late && R.toMin(og.from) <= R.toMin(sd[0])) { const li = R.lateInfo(og.to, R.minOfDay(ts)); if (!li.late) Object.assign(m, R.scoreIn(e, S.marks, CTX, R.tsOf(date, sd[0])), { early: false }); else Object.assign(m, sc, li); } else Object.assign(m, sc); } }
  if (f.action === 'out') { m.clean = true; if (f.early) { m.early = true; m.authBy = 'Administración'; } if (f.isCloser) m.closer = true; if (extra || free) m.extra = true; }
  if (S.marks.some(x => x.id === m.id)) return home();
  if (f.action === 'out' || ((f.action === 'in' || f.action === 'lunch_out') && openOut(e) && R.toMin(openOut(e).to) <= R.minOfDay(ts))) { const og = openOut(e); if (og) { let hb = R.hm(ts); if (!DEMO && navigator.onLine) { try { const r = await api({ action: 'outing_back', t: localStorage.getItem('pel_dev') || '', out: { id: og.id } }); if (r.ok && r.back) hb = r.back; } catch (x) {} } og.back = hb; } }
  await dbPut(m); S.marks.push(m); stopCam(); syncOutbox();
  result(m, before);
}

/* ---------------- Resultados ---------------- */
function statCards(items) { return `<div class="stats">${items.map(([v, l, ic]) => `<div class="stat"><b>${ic ? `<svg><use href="#${ic}"/></svg>` : ''}${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>`; }
function result(m, before) {
  const e = S.flow.emp, st = stats(e), first = e.boss ? window.Daily.nick(m.date) : e.name, hm = R.hm(m.ts), bday = isBday(e, m.date), fst = m.type === 'in' && R.fiesta(e, m.date); let hero = '', pose = 'thumbs', extraHTML = '', eb = '', msg = '', late = false, com = null;
  if (m.type === 'in') {
    late = !!m.late;
    if (fst) { late = false; eb = 'Cita consular'; pose = 'cheer'; hero = stkWords('¡Felicidades!', '') + ' ' + stkWords('¡Te vas a Estados Unidos!', 'g'); msg = 'La familia Pelican te felicita.'; }
    else if (R.openDay(e, m.date) && R.quitoDay(m.date)) { late = false; eb = 'Fiestas de Quito'; pose = 'cheer'; hero = stkWords('¡Viva', '') + ' ' + stkWords('Quito!', 'g'); msg = 'Felices fiestas de Quito, ' + first + '. Hoy tu entrada va libre: sin atraso ni multa, y tu racha sigue intacta.'; }
    else if (R.openDay(e, m.date) && R.freeDay(m.date)) { late = false; eb = 'Desayuno navideño'; pose = 'cheer'; hero = stkWords('¡Feliz', '') + ' ' + stkWords('Navidad!', 'g'); msg = 'Hoy es el desayuno navideño, ' + first + '. Tu entrada va libre: sin atraso ni multa, y tu racha sigue intacta.'; }
    else if (R.passDay(e, m.date)) { late = false; eb = 'Día libre'; pose = 'cheer'; hero = stkWords('¡Gracias por venir,', '') + ' ' + stkWords(first + '!', 'g'); msg = 'Hoy tu marca va libre: sin atraso ni multa. Entras y sales a la hora que quieras.'; }
    else if (m.extra && m.late) { const b = Math.ceil(m.lateMin / 60); late = true; eb = 'Jornada especial con retraso'; pose = 'think'; hero = stkWords('Llegaste a las ' + hm, ''); msg = `Multa de $${m.fine} (${b} ${b === 1 ? 'hora o fracción' : 'horas o fracción'} de retraso). Tu jornada cuenta como horas extra.`; }
    else if (m.extra) { eb = m.holiday ? 'Feriado' : 'Jornada especial'; hero = stkWords('¡Gracias por venir,', '') + ' ' + stkWords(first + '!', 'g'); msg = m.holiday ? 'Hoy es feriado: sin atrasos ni multas. Entras y sales a la hora que quieras, y tus horas cuentan.' : 'Llegaste a tiempo. Tu jornada de hoy cuenta como horas extra.'; pose = 'cheer'; }
    else if (m.first) { eb = 'Primer día'; hero = stkWords('¡Bienvenido/a,', '') + ' ' + stkWords(first + '!', 'g'); msg = 'Hoy es tu primer día: tu hora de entrada queda registrada y no lleva multa. Desde mañana empieza tu racha.'; pose = 'cheer'; }
    else if (late) { const b = Math.ceil(m.lateMin / 60); eb = 'Entrada con retraso'; pose = 'think'; hero = stkWords('Llegaste a las ' + hm, '');
      msg = `Multa de $${m.fine} (${b} ${b === 1 ? 'hora o fracción' : 'horas o fracción'} de retraso). ${DEMO ? 'Queda registrado con tu foto.' : 'Te llegará un correo con el detalle.'} Mañana empiezas una racha nueva.`; }
    else if (R.newYearDay(m.date)) { eb = 'Año nuevo'; pose = 'cheer'; hero = stkWords('¡Feliz', '') + ' ' + stkWords('2027, ' + first + '!', 'g');
      msg = (st.streak >= 2 ? `Llegaste a tiempo y llevas ${st.streak} días de racha. ` : 'Llegaste a tiempo. ') + '¡Que este año venga con todo! Gracias por empezarlo con el Team.'; }
    else if (bday) { eb = 'Hoy es tu cumpleaños'; hero = stkWords('¡Feliz cumpleaños,', '') + ' ' + stkWords(first + '!', 'g'); pose = 'cheer';
      msg = st.streak >= 2 ? `Llegaste a tiempo, llevas ${st.streak} días de racha y hoy el equipo celebra contigo.` : 'Llegaste a tiempo y hoy el equipo celebra contigo.'; }
    else if (R.openDay(e, m.date)) { eb = 'Día fuera de base'; hero = stkWords('¡Gracias por llegar,', '') + ' ' + stkWords(first + '!', 'g'); pose = 'cheer';
      msg = 'Hoy estuviste fuera de base: sin atraso ni multa y tu racha sigue intacta.'; }
    else { eb = 'Entrada registrada'; hero = stkWords('¡Llegaste a tiempo,', '') + ' ' + stkWords(first + '!', 'g');
      msg = st.streak >= 2 ? `Llevas ${st.streak} días seguidos llegando a tiempo. Buen trabajo.` : 'Entrada registrada. ¡Vamos por la racha!'; }
    if (R.welcome(m.date) && !late && !m.extra && !R.newYearDay(m.date)) msg = first + ': ' + R.welcome(m.date).toLowerCase() + '. ' + msg;
    const newM = st.medals.filter(k => !before.includes(k)); if (newM.length) pose = 'cheer';
    com = late && !m.extra && !m.first && !e.boss && m.fine > 0 ? comodinOf(e) : null;
    const rk = st.rank, fl = [];
    extraHTML = (fst ? fiestaCard(first) : bday ? bdayCard(m.date) : quoteHTML()) + (m.extra || e.boss || m.first ? '' : `${statCards([[String(st.streak), 'Racha (días)', 'i-flame'], ['+' + m.pts, 'Puntos de hoy'], [String(st.monthPts), 'Puntos del mes']])}
      <div class="panel"><div class="rk"><span>${esc(rk.name)}${rk.prize ? ` · ${esc(rk.prize)}` : ''}</span><span>${rk.next ? `${rk.next.need} pts para ${esc(rk.next.name)}` : '¡Rango máximo!'}</span></div><div class="bar2"><i id="bar"></i></div></div>
      <div class="duo"><div class="panel"><h3>Tu semana</h3><div class="week">${st.week.map(d => `<div class="day ${d.s}">${d.d}<svg>${d.s === 'ok' ? '<use href="#i-check"/>' : d.s === 'late' ? '<use href="#i-clock"/>' : d.s === 'today' ? '<use href="#i-sun"/>' : ''}</svg></div>`).join('')}</div></div>
      <div class="panel"><h3>Medallas</h3><div class="medals">${Object.keys(MEDALS).map(k => `<div class="medal ${st.medals.includes(k) ? 'got' : ''} ${newM.includes(k) ? 'new' : ''}"><svg><use href="#${MEDALS[k][1]}"/></svg>${MEDALS[k][0]}</div>`).join('')}</div></div></div>`);
    S.barPct = Math.round(st.rank.progress * 100);
  } else if (m.type === 'lunch_out') {
    pose = 'armout'; eb = 'Salida a almuerzo'; hero = stkWords('¡Buen provecho,', '') + ' ' + stkWords(first + '!', 'g');
    msg = `Tienes ${CFG.LUNCH_MIN} minutos. Regresa antes de las ${R.hm(m.ts + CFG.LUNCH_MIN * 60000)}. Tu contador ya corre en la pantalla de inicio.`;
  } else if (m.type === 'lunch_in') {
    const mins = R.lunchMinutes(st.today); pose = 'side'; eb = 'Regreso de almuerzo'; hero = stkWords('¡De vuelta,', '') + ' ' + stkWords(first + '!', 'g');
    msg = mins > CFG.LUNCH_MIN ? `Almorzaste ${mins} min: te pasaste ${mins - CFG.LUNCH_MIN}. Mañana lo cuidamos.` : mins < CFG.LUNCH_MIN ? `Fue un almuerzo corto (${mins} min).` : `Almorzaste justo ${mins} min. ¡Perfecto!`;
  } else {
    const inM = st.today.in, mins = R.lunchMinutes(st.today) || 0, worked = Math.max(0, Math.round((m.ts - inM.ts) / 60000) - mins);
    pose = 'wave'; eb = 'Salida registrada'; hero = stkWords('¡Hasta mañana,', '') + ' ' + stkWords(first + '!', 'g');
    msg = m.closer ? 'Gracias por cerrar la oficina esta semana.' : 'Gracias por dejar la oficina lista.';
    extraHTML = statCards([[R.hm(inM.ts), 'Entrada'], [mins ? mins + ' min' : '—', 'Almuerzo'], [hm, 'Salida']]) + `<div class="panel"><h3>Hoy trabajaste</h3><div class="amt" style="font-size:30px;font-weight:800;color:var(--g1)">${fmtMin(worked)}</div></div>`;
  }
  if (bday && m.type !== 'in') extraHTML = bdayCard(m.date) + extraHTML;
  const comHTML = com ? `<div class="panel" style="border:1px solid #E8C766"><h3>${coinSVG} Tienes un comodín</h3><p style="margin:4px 0 10px;font-weight:600">Hoy llegaste tarde (multa de $${m.fine}). ¿Quieres usar tu comodín para perdonarla?</p><button class="btn blue" id="usecom" type="button">Usar mi comodín</button></div>` : '';
  const offline = !m.verified ? '<p class="empty" style="margin-top:8px">Hora no verificada por internet. Se confirma sola al volver la conexión.</p>' : '';
  $('#s-res').innerHTML = `<div class="res"><div class="main"><div class="hero ${late ? 'late' : ''}"><div class="eb">${eb} · ${hm}</div><div class="stk-wrap">${hero}</div><p>${esc(msg)}</p>${offline}</div>${comHTML}${extraHTML}
    <div class="actions"><button class="btn ghost" id="done">Listo</button></div></div><img class="jay" src="assets/jay-${pose}.webp" alt=""></div>`;
  $('#done').onclick = home; go('s-res');
  if (com) $('#usecom').onclick = () => useComodin(m, com);
  if (S.barPct != null && $('#bar')) { const p = S.barPct; setTimeout(() => { $('#bar').style.width = p + '%'; }, 80); }
  if (fst) confetti(true, true); else if (bday) confetti(true); else if (m.type === 'in' && !late && !m.extra && (stats(e).medals.length > before.length || pose === 'cheer')) confetti(); else if (m.type === 'in' && !late) confetti();
  S.barPct = null; autoHome(fst ? 45000 : 0);
}
let rt; function autoHome(ms) { clearTimeout(rt); rt = setTimeout(home, ms || 22000); }

function confetti(party, usa) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const c = $('#confetti'), x = c.getContext('2d'); c.width = innerWidth; c.height = innerHeight;
  const cols = usa ? ['#B22234', '#F5F8F7', '#3C3B6E', '#E8C766', '#6FB7DA'] : ['#8DD3A2', '#9BDAAE', '#C9EAD3', '#6FB7DA', '#F5F8F7'].concat(party ? ['#E8C766', '#E8C766', '#F2DC9B'] : []);
  const ps = Array.from({ length: party ? 220 : 120 }, () => ({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5, w: 6 + Math.random() * 7, h: 10 + Math.random() * 8, vy: 2 + Math.random() * 4, vx: -1.5 + Math.random() * 3, r: Math.random() * 6, vr: -.2 + Math.random() * .4, c: cols[Math.floor(Math.random() * cols.length)] }));
  let n = 0; (function t() { x.clearRect(0, 0, c.width, c.height); ps.forEach(p => { p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); x.restore(); }); if (++n < (party ? 420 : 240)) requestAnimationFrame(t); else x.clearRect(0, 0, c.width, c.height); })();
}

/* ---------------- Sincronización (se activa cuando exista el backend) ---------------- */
async function syncOutbox() {
  if (DEMO || !navigator.onLine) return;
  for (const m of S.marks.filter(x => !x.synced)) {
    try {
      const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action: 'mark', mark: m, t: localStorage.getItem('pel_dev') || '' }) }).then(r => r.json());
      if (r.ok) { m.synced = true; if (r.now) T.setOffset(r.now - Date.now()); await dbPut(m); }
    } catch (e) { break; }
  }
  renderNet();
}

/* ---------------- Conexión con el servidor (modo real) ---------------- */
const api = body => fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }).then(r => r.json());
async function enrollIfNeeded() {
  const key = qs.get('enroll'); if (DEMO || !key) return;
  try {
    const r = await api({ action: 'enroll', key, office: qs.get('office') || (window.PEL_CONFIG || {}).OFFICE, name: 'Tablet ' + (qs.get('office') || '') });
    if (r.ok) { localStorage.setItem('pel_dev', r.token); history.replaceState(null, '', location.pathname); }
    else alert('La llave de enlace no es válida o ya se usó.');
  } catch (e) { alert('No pude enlazar la tablet. Revisa la conexión a internet.'); }
}
function applyBoot(b) {
  TEAM = b.team.filter(e => !R.pausedOf(e.id)); PAUSED = b.team.filter(e => R.pausedOf(e.id)); CTX = b.ctx; S.quotes = b.quotes && b.quotes.length ? b.quotes : null; S.jar = b.jar || 0; S.porCobrar = b.porCobrar || 0; OFFICE = 'Oficina ' + b.office;
  if (b.now) T.setOffset(b.now - Date.now());
  TEAM.forEach(e => PINS[e.id] = e.pin); S.outs = b.outs || {}; S.premios = b.premios || [];
  const local = S.marks.filter(m => !m.synced), ids = {}; local.forEach(m => ids[m.id] = 1);
  S.marks = b.marks.filter(m => !ids[m.id]).concat(local);
}
async function loadBoot() {
  if (DEMO) return;
  try { applyBoot(JSON.parse(localStorage.getItem('pel_boot') || 'null') || (() => { throw 0; })()); } catch (e) {}
  if (!navigator.onLine) return;
  try {
    const b = await api({ action: 'bootstrap', t: localStorage.getItem('pel_dev') || '' });
    if (b.ok) { localStorage.setItem('pel_boot', JSON.stringify(b)); applyBoot(b); }
    else if (b.error === 'device') document.body.insertAdjacentHTML('beforeend', '<div class="modal on"><div class="mbox"><h2>Tablet sin enlazar</h2><p>Abre el enlace de enlace (con ?enroll=…) en esta tablet.</p></div></div>');
  } catch (e) {}
}

/* ---------------- Arranque ---------------- */
(async () => {
  if (DEMO && qs.get('reset')) await new Promise(r => { const q = indexedDB.deleteDatabase('pelican-demo'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  await openDB(); await enrollIfNeeded();
  let marks = await dbAll();
  if (DEMO) {
    await initPins();
    if (!marks.length) { const d = today(); marks = seedHistory(d); if (qs.get('demo') === 'day') marks = marks.concat(seedToday(d, marks)); await dbPutMany(marks); }
    S.marks = marks;
    if (qs.has('prem')) { const a = TEAM.filter(x => !x.boss); S.premios = [{ id: a[0].id + '|2026-10', emp: a[0].id, mes: '2026-10', rango: 'Planeador', premio: 'Vale de café o snack', tipo: 'vale', est: 'ganado', vence: '2026-12-30' }, { id: a[1].id + '|2026-10', emp: a[1].id, mes: '2026-10', rango: 'Pelícano', premio: 'Comodín: perdona una multa', tipo: 'comodin', est: 'disponible', vence: '2026-12-30' }]; }
  } else { S.marks = marks; await loadBoot(); }
  home();
  setInterval(tick, 1000); setInterval(() => { if (S.screen === 's-home') home(); }, 60000); setInterval(syncOutbox, 30000);
  setInterval(async () => { if (!DEMO && S.screen === 's-home') { await loadBoot(); } }, 60000);
  /* Modo tablet fija: pantalla completa, pantalla siempre encendida y modo ligero para equipos modestos */
  const inFs = () => !!(document.fullscreenElement || matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches);
  const goFs = () => { const el = document.documentElement, f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) { try { const r = f.call(el); if (r && r.catch) r.catch(() => {}); } catch (e) {} } };
  const syncFs = () => document.documentElement.classList.toggle('isfs', inFs());
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#fsb')) goFs(); });
  let fsTried = false; document.addEventListener('pointerup', e => { if (!fsTried && e.pointerType === 'touch' && !inFs()) { fsTried = true; goFs(); } }, { passive: true });
  document.addEventListener('fullscreenchange', syncFs); syncFs();
  const keepOn = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) {} };
  keepOn(); document.addEventListener('visibilitychange', keepOn); document.addEventListener('pointerup', keepOn, { passive: true });
  if ((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)) document.documentElement.classList.add('lite');
  addEventListener('online', () => { renderNet(); syncOutbox(); loadBoot(); }); addEventListener('offline', renderNet);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    /* La tablet queda abierta todo el día: busca versión nueva cada 10 min y se recarga sola cuando está libre en el inicio. */
    let hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtl) NEED_RELOAD = true; hadCtl = true; });
    navigator.serviceWorker.register('sw.js').then(reg => { setInterval(() => reg.update().catch(() => {}), 10 * 60000); }).catch(() => {});
  }
  window.__pelican = { S, R, T, get TEAM() { return TEAM; } };
})();
})();

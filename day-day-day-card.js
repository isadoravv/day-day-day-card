/*
 * Day day day — carte Home Assistant
 * Planifier ses journées en douceur : une réserve de tâches, des jours en cartes,
 * l'agenda Google, un minuteur de concentration et zéro culpabilité.
 * v0.2.0 — MIT
 */
const JD_VERSION = '0.2.0';

const JD_DEFAULT_TAGS = [
  { id: 'jardin',   label: 'Jardin / dehors', icon: '🌿', color: '#9BD3A8' },
  { id: 'maison',   label: 'Maison',          icon: '🏠', color: '#F6D38B' },
  { id: 'ordi',     label: "Devant l'ordi",   icon: '💻', color: '#9CC5F0' },
  { id: 'physique', label: 'Physique',        icon: '💪', color: '#F7B69A' },
  { id: 'creatif',  label: 'Créatif',         icon: '🎨', color: '#C9B4F2' },
  { id: 'pro',      label: 'Boulot',          icon: '💼', color: '#8FD0CB' },
  { id: 'admin',    label: 'Paperasse',       icon: '📄', color: '#C3CBD8' },
  { id: 'appel',    label: 'Appel / message', icon: '📞', color: '#F5B3C8' },
  { id: 'sortie',   label: 'Sortie / courses', icon: '🚗', color: '#F4C27F' },
  { id: 'moi',      label: 'Pour moi',        icon: '🌸', color: '#F2B8E0' },
  { id: 'calme',    label: "Peu d'énergie",   icon: '🔋', color: '#B5E3D8' },
  { id: 'ensemble', label: 'À plusieurs',     icon: '👥', color: '#D9C6A5' },
];

const JD_PRESETS = [
  { id: 'prio',    label: '🔥 Urgent & important', test: (t) => t.u && t.i },
  { id: 'rapide',  label: '⚡ Rapide (≤ 15 min)',   test: (t) => (t.dur || 0) <= 15 },
  { id: 'doux',    label: "🔋 Peu d'énergie",       test: (t) => t.t.includes('calme') },
  { id: 'dehors',  label: '🌿 Dehors',              test: (t) => t.t.includes('jardin') || t.t.includes('sortie') },
  { id: 'pasordi', label: "🛋️ Loin de l'ordi",      test: (t) => !t.t.includes('ordi') },
  { id: 'pasphys', label: '🪶 Pas physique',         test: (t) => !t.t.includes('physique') },
  { id: 'creatif', label: '🎨 Créatif',              test: (t) => t.t.includes('creatif') },
];

const JD_DURATIONS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
const JD_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JD_DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const JD_DAYS_S = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const JD_MONTHS_S = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JD_CHEERS = ['✨ Bien joué !', '🌱 Une de faite !', '🎉 Bravo !', '💛 Chouette, ça avance', '⭐ Coché !'];

/* ---------- utilitaires ---------- */
const z2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${z2(d.getMonth() + 1)}-${z2(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = (d) => `${z2(d.getHours())}:${z2(d.getMinutes())}`;
function fmtDur(min) {
  min = Math.round(min || 0);
  if (!min) return '0 min';
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${z2(m)}` : `${h} h`;
}
function lsGet(k, def) { try { const v = localStorage.getItem(k); return v === null ? def : JSON.parse(v); } catch (e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }

/* Métadonnées rangées dans la description de la tâche HA, dernière ligne « ddd:{...} » */
const META_RE = /(?:^|\n)ddd:(\{[^\n]*\})\s*$/;
function parseDesc(desc) {
  desc = desc || '';
  const m = desc.match(META_RE);
  if (!m) return { meta: {}, notes: desc.trim() };
  let meta = {};
  try { meta = JSON.parse(m[1]); } catch (e) { meta = {}; }
  return { meta, notes: desc.slice(0, m.index).trim() };
}
function buildDesc(notes, meta) {
  const c = {};
  if (meta.d) c.d = meta.d;
  if (meta.u) c.u = 1;
  if (meta.i) c.i = 1;
  if (meta.t && meta.t.length) c.t = meta.t;
  if (meta.day) c.day = meta.day;
  if (meta.done) c.done = meta.done;
  if (meta.s && meta.s.length) c.s = meta.s;
  if (meta.r) c.r = meta.r;                       // répétition : 'd' (tous les jours) ou [0..6] (jours de la semaine, 0 = dimanche)
  if (meta.r && meta.m) c.m = meta.m;             // moment de la journée
  if (meta.r && meta.h && Object.keys(meta.h).length) c.h = meta.h; // historique court : { 'AAAA-MM-JJ': 1 fait | 0 sauté }
  return (notes && notes.trim() ? notes.trim() + '\n\n' : '') + 'ddd:' + JSON.stringify(c);
}
const stepsSum = (s) => s.reduce((a, x) => a + (Number(x.d) || 0), 0);
function normRep(r) {
  if (r === 'd') return 'd';
  if (Array.isArray(r)) { const a = r.map(Number).filter((x) => x >= 0 && x <= 6); return a.length ? a : null; }
  return null;
}
function normItem(it) {
  const { meta, notes } = parseDesc(it.description);
  const r = normRep(meta.r);
  const s = Array.isArray(meta.s) ? meta.s.filter((x) => x && typeof x.n === 'string') : [];
  const d = Number(meta.d) || 0;
  const sum = stepsSum(s);
  return {
    uid: it.uid, summary: it.summary || '(sans titre)', notes,
    // une routine n'est jamais « terminée » : son état dépend du jour (voir h)
    done: !r && it.status === 'completed',
    d, dur: d || sum, dAuto: !d && sum > 0,
    u: !!meta.u, i: !!meta.i, t: Array.isArray(meta.t) ? meta.t : [],
    day: r ? null : (meta.day || null), doneDay: meta.done || null, s,
    r, rt: !!r, m: r ? (meta.m || null) : null, h: r && meta.h && typeof meta.h === 'object' ? meta.h : {}, meta,
  };
}
/* une routine vue un jour donné : faite ou pas, étapes cochées ce jour-là seulement */
const occursOn = (t, k) => t.r === 'd' || (Array.isArray(t.r) && t.r.includes(parseYmd(k).getDay()));
function routineOn(t, k) {
  return { ...t, rday: k, done: t.h[k] === 1, s: t.s.map((x) => ({ ...x, ok: x.ok === k ? 1 : undefined })) };
}
function pruneHist(h) {
  const lim = ymd(addDays(new Date(), -14));
  return Object.fromEntries(Object.entries(h).filter(([k]) => k >= lim));
}
const stepOk = (t, x) => (t.rt ? x.ok === 1 : !!x.ok);
const prioScore = (t) => (t.u && t.i ? 0 : t.i ? 1 : t.u ? 2 : 3);
const sortTasks = (a, b) => (a.done - b.done) || (prioScore(a) - prioScore(b)) || ((a.dur || 999) - (b.dur || 999)) || a.summary.localeCompare(b.summary);
const JD_MOMENTS = [
  { id: 'matin', label: 'Matin', icon: '🌅' },
  { id: 'midi',  label: 'Midi', icon: '☀️' },
  { id: 'aprem', label: 'Après-midi', icon: '🌤️' },
  { id: 'soir',  label: 'Soir', icon: '🌙' },
];
const momentIdx = (m) => { const i = JD_MOMENTS.findIndex((x) => x.id === m); return i < 0 ? 9 : i; };
const sortRoutines = (a, b) => (momentIdx(a.m) - momentIdx(b.m)) || a.summary.localeCompare(b.summary);
const JD_WEEK = [1, 2, 3, 4, 5, 6, 0]; // lundi → dimanche
function repLabel(r) {
  if (r === 'd') return 'Tous les jours';
  if (!Array.isArray(r)) return '';
  const a = [...r].sort((x, y) => JD_WEEK.indexOf(x) - JD_WEEK.indexOf(y));
  if (a.length === 7) return 'Tous les jours';
  if (a.join() === '1,2,3,4,5') return 'En semaine';
  if (a.join() === '6,0') return 'Le week-end';
  if (a.length === 1) return `Le ${JD_DAYS[a[0]]}`;
  return a.map((x) => JD_DAYS_S[x]).join(' ');
}

/* ---------- la carte ---------- */
class DayDayDayCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._items = [];
    this._events = [];
    this._drag = null;
    this._press = null;
    this._sheet = null;
    this._pendingRender = false;
    this._firstScroll = true;
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this.shadowRoot.addEventListener('click', (e) => this._onClick(e));
    this.shadowRoot.addEventListener('input', (e) => this._onInput(e));
    this.shadowRoot.addEventListener('change', (e) => { if (e.target.dataset && e.target.dataset.f === 'step-d' && this._sheet) this._render(); });
    this.shadowRoot.addEventListener('keydown', (e) => this._onKey(e));
    this.shadowRoot.addEventListener('pointerdown', this._onPointerDown);
    this.shadowRoot.addEventListener('contextmenu', (e) => { if (e.target.closest && e.target.closest('.task')) e.preventDefault(); });
    this.addEventListener('touchmove', (e) => { if (this._drag) e.preventDefault(); }, { passive: false });
  }

  static getStubConfig(hass) {
    const e = hass && Object.keys(hass.states).find((k) => k.startsWith('todo.') && k !== 'todo.shopping_list');
    return { entity: e || 'todo.mes_taches' };
  }

  setConfig(config) {
    if (!config || !config.entity) throw new Error('Day day day : indique « entity: todo.xxx » (une liste de tâches locale).');
    this._config = {
      title: 'Ma journée', days: 7, day_capacity_hours: 6, evening_hour: 19, day_end_hour: 22,
      calendars: [], focus_light: null, ai_task_entity: null, ...config,
    };
    this._config.calendars = (this._config.calendars || []).map((c, i) => (typeof c === 'string' ? { entity: c } : c))
      .map((c, i) => ({ color: ['#C9B4F2', '#9CC5F0', '#F5B3C8', '#9BD3A8'][i % 4], ...c }));
    this._tags = config.tags || JD_DEFAULT_TAGS;
    this._tagMap = Object.fromEntries(this._tags.map((t) => [t.id, t]));
    this._k = 'ddd:' + this._config.entity + ':';
    this._ui = {
      stockOpen: lsGet(this._k + 'stockOpen', false),
      focus: lsGet(this._k + 'focus', false),
      preset: null,
      tagFilter: {},
      moreF: false,
      soloStock: false,          // réserve en mode « Juste aujourd'hui » : fermée par défaut
      rtOpen: false,             // section « Mes routines »
      openSubs: new Set(),       // étapes dépliées sur place (clé uid|jour)
    };
    this._allDone = null;        // proposition « tout est coché, marquer comme fait ? » (clé uid|jour)
    this._timer = lsGet(this._k + 'timer', null);
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    const dark = !!(hass.themes && hass.themes.darkMode);
    if (dark !== this._dark) { this._dark = dark; this._render(); }
    if (first || !this._unsub) this._init();
  }

  getCardSize() { return 10; }

  connectedCallback() {
    if (this._hass && !this._unsub) this._init();
    if (!this._tick) this._tick = setInterval(() => this._onTick(), 1000);
  }

  disconnectedCallback() {
    clearInterval(this._tick); this._tick = null;
    clearInterval(this._evTimer); this._evTimer = null;
    if (this._unsub) { try { this._unsub(); } catch (e) { /* */ } }
    this._unsub = null; this._subscribing = false;
  }

  /* ---------- données ---------- */
  async _init() {
    if (this._subscribing || !this._hass || !this._config) return;
    this._subscribing = true;
    try {
      this._unsub = await this._hass.connection.subscribeMessage((msg) => {
        this._items = msg.items || [];
        this._error = null;
        this._loaded = true;
        this._scheduleRender();
      }, { type: 'todo/item/subscribe', entity_id: this._config.entity });
    } catch (e) {
      this._error = `Je n'arrive pas à lire ${this._config.entity}. Vérifie que la liste existe (Paramètres → Intégrations → To-do local).`;
      this._render();
      return;
    }
    this._fetchEvents();
    clearInterval(this._evTimer);
    this._evTimer = setInterval(() => this._fetchEvents(), 15 * 60 * 1000);
  }

  async _fetchEvents() {
    const cals = this._config.calendars;
    if (!cals.length || !this._hass) return;
    const start = addDays(this._midnight(), -1);
    const end = addDays(this._midnight(), this._config.days);
    const out = [];
    await Promise.all(cals.map(async (c) => {
      try {
        const evs = await this._hass.callApi('GET', `calendars/${c.entity}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
        (evs || []).forEach((ev) => out.push({ ...ev, _color: c.color }));
      } catch (e) { /* calendrier absent : on ignore */ }
    }));
    this._events = out;
    this._scheduleRender();
  }

  _midnight() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }

  _model() {
    const now = new Date();
    const today = ymd(now);
    const tasks = this._items.map(normItem);
    const keys = [];
    for (let i = -1; i < this._config.days; i++) keys.push(ymd(addDays(now, i)));
    const byDay = Object.fromEntries(keys.map((k) => [k, { tasks: [], routines: [], events: [], allDay: [] }]));
    tasks.forEach((t) => {
      if (t.rt) {
        keys.forEach((k) => {
          if (k < today ? t.h[k] === 1 : occursOn(t, k) && t.h[k] !== 0) byDay[k].routines.push(routineOn(t, k));
        });
        return;
      }
      const k = t.done ? (t.doneDay || t.day) : (t.day && t.day >= today ? t.day : null);
      if (k && byDay[k]) byDay[k].tasks.push(t);
    });
    this._events.forEach((ev) => {
      if (ev.start && ev.start.date) {
        let d = parseYmd(ev.start.date);
        const endD = ev.end && ev.end.date ? parseYmd(ev.end.date) : addDays(d, 1);
        while (d < endD) { const k = ymd(d); if (byDay[k]) byDay[k].allDay.push(ev); d = addDays(d, 1); }
      } else if (ev.start && ev.start.dateTime) {
        const s = new Date(ev.start.dateTime), e = new Date(ev.end && ev.end.dateTime ? ev.end.dateTime : ev.start.dateTime);
        const k = ymd(s);
        if (byDay[k]) byDay[k].events.push({ ...ev, _s: s, _e: e, _min: Math.max(0, (e - s) / 60000) });
      }
    });
    keys.forEach((k) => { byDay[k].tasks.sort(sortTasks); byDay[k].routines.sort(sortRoutines); byDay[k].events.sort((a, b) => a._s - b._s); });
    const stock = tasks.filter((t) => !t.rt && !t.done && (!t.day || t.day < today)).sort(sortTasks);
    const routines = tasks.filter((t) => t.rt).sort(sortRoutines);
    return { now, today, keys, byDay, stock, routines, tasks };
  }

  _filteredStock(stock) {
    const p = JD_PRESETS.find((x) => x.id === this._ui.preset);
    const tf = this._ui.tagFilter;
    return stock.filter((t) => {
      if (p && !p.test(t)) return false;
      for (const [id, mode] of Object.entries(tf)) {
        if (mode === 'with' && !t.t.includes(id)) return false;
        if (mode === 'without' && t.t.includes(id)) return false;
      }
      return true;
    });
  }

  /* ---------- écritures vers Home Assistant ---------- */
  _raw(uid) { return this._items.find((i) => i.uid === uid); }

  async _update(uid, ch) {
    const it = this._raw(uid);
    if (!it) return;
    const t = normItem(it);
    const meta = { ...t.meta, ...(ch.meta || {}) };
    const notes = ch.notes !== undefined ? ch.notes : t.notes;
    const data = { entity_id: this._config.entity, item: uid, description: buildDesc(notes, meta) };
    if (ch.summary !== undefined && ch.summary.trim() && ch.summary.trim() !== it.summary) data.rename = ch.summary.trim();
    if (ch.done !== undefined) data.status = ch.done ? 'completed' : 'needs_action';
    it.description = data.description;
    if (data.rename) it.summary = data.rename;
    if (data.status) it.status = data.status;
    this._render();
    try { await this._hass.callService('todo', 'update_item', data); }
    catch (e) { this._toast('Oups, la modification n’est pas passée'); }
  }

  async _add(summary, meta, notes) {
    try {
      await this._hass.callService('todo', 'add_item', { entity_id: this._config.entity, item: summary, description: buildDesc(notes, meta) });
    } catch (e) { this._toast('Oups, la tâche n’a pas été ajoutée'); }
  }

  async _remove(uid) {
    this._items = this._items.filter((i) => i.uid !== uid);
    this._render();
    try { await this._hass.callService('todo', 'remove_item', { entity_id: this._config.entity, item: [uid] }); }
    catch (e) { this._toast('Oups, suppression impossible'); }
  }

  _plan(uid, day) { this._update(uid, { meta: { day: day || null } }); }

  _cheer() {
    this._toast(JD_CHEERS[Math.floor(Math.random() * JD_CHEERS.length)]);
    if (navigator.vibrate) navigator.vibrate([12, 40, 12]);
  }

  _timerOn(uid, day) { const tm = this._timer; return !!tm && tm.uid === uid && (!day || !tm.day || tm.day === day); }

  /* day : le jour concerné (utile pour les routines, faites jour par jour) */
  _toggleDone(uid, day) {
    const it = this._raw(uid); if (!it) return;
    const t = normItem(it);
    this._allDone = null;
    if (t.rt) {
      const k = day || ymd(new Date());
      const h = { ...t.h };
      if (h[k] === 1) { delete h[k]; this._update(uid, { meta: { h: pruneHist(h) } }); return; }
      h[k] = 1;
      if (this._timerOn(uid, k)) this._stopTimer(false);
      this._update(uid, { meta: { h: pruneHist(h) } });
      this._cheer();
      return;
    }
    if (t.done) { this._update(uid, { done: false, meta: { done: null } }); return; }
    if (this._timerOn(uid)) this._stopTimer(false);
    this._update(uid, { done: true, meta: { done: ymd(new Date()) } });
    this._cheer();
  }

  /* « Pas aujourd'hui » : la routine disparaît de ce jour, sans rien de « raté » */
  _skip(uid, day, undo) {
    const it = this._raw(uid); if (!it) return;
    const t = normItem(it); if (!t.rt) return;
    const k = day || ymd(new Date());
    const h = { ...t.h };
    if (undo) delete h[k]; else h[k] = 0;
    if (!undo && this._timerOn(uid, k)) this._stopTimer(false);
    this._update(uid, { meta: { h: pruneHist(h) } });
    this._toast(undo ? '🔁 Elle est de retour' : (k === ymd(new Date()) ? '🌿 Pas aujourd’hui, c’est noté' : '🌿 Pas ce jour-là, c’est noté'));
  }

  /* cocher une étape ; pour une routine, la coche ne vaut que pour ce jour */
  _toggleStep(uid, i, day) {
    const it = this._raw(uid); if (!it) return;
    const t = normItem(it);
    const k = day || ymd(new Date());
    const s = t.s.map((x, j) => {
      if (j !== i) return x;
      const on = t.rt ? x.ok === k : !!x.ok;
      return { ...x, ok: on ? undefined : (t.rt ? k : 1) };
    });
    const view = t.rt ? routineOn({ ...t, s }, k) : { ...t, s };
    const key = `${uid}|${t.rt ? k : ''}`;
    const all = view.s.length && view.s.every((x) => stepOk(view, x));
    this._allDone = all && !view.done ? key : (this._allDone === key ? null : this._allDone);
    this._update(uid, { meta: { s } });
    if (all && !view.done) {
      this._toast('🎉 Toutes les étapes sont faites !');
      if (navigator.vibrate) navigator.vibrate([15, 50, 15, 50, 30]);
    }
  }

  /* ---------- minuteur de concentration ---------- */
  _startTimer(uid, minutes, day, step) {
    this._timer = { uid, day: day || null, step: step === undefined || step === null || step === '' ? null : Number(step), start: Date.now(), dur: Math.max(1, minutes) * 60000, paused: null };
    lsSet(this._k + 'timer', this._timer);
    if (!this._ui.focus) this._ui.soloStock = false;
    this._ui.focus = true; lsSet(this._k + 'focus', true);
    this._sheet = null;
    this._render();
  }
  _stopTimer(render = true) {
    this._timer = null; lsSet(this._k + 'timer', null);
    if (render) this._render();
  }
  _pauseTimer() {
    const tm = this._timer; if (!tm) return;
    if (tm.paused) { tm.start += Date.now() - tm.paused; tm.paused = null; } else tm.paused = Date.now();
    lsSet(this._k + 'timer', tm); this._render();
  }
  _timerLeft() {
    const tm = this._timer; if (!tm) return 0;
    const ref = tm.paused || Date.now();
    return Math.max(0, tm.dur - (ref - tm.start));
  }
  _onTick() {
    const today = ymd(new Date());
    if (this._lastDay && this._lastDay !== today) { this._fetchEvents(); this._render(); }
    this._lastDay = today;
    if (this._timer) {
      const left = this._timerLeft();
      const el = this.shadowRoot.querySelector('.ring');
      if (el) {
        el.style.setProperty('--p', String(1 - left / this._timer.dur));
        const txt = this.shadowRoot.querySelector('.ring-time');
        if (txt) txt.textContent = `${Math.floor(left / 60000)}:${z2(Math.floor((left % 60000) / 1000))}`;
      }
      if (left <= 0 && !this._timer.rang) {
        this._timer.rang = true; lsSet(this._k + 'timer', this._timer);
        if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 400]);
        if (this._config.focus_light && this._hass) this._hass.callService('light', 'turn_on', { entity_id: this._config.focus_light, flash: 'long' }).catch(() => {});
        this._toast('⏰ Le temps est écoulé. Tu peux finir, faire une pause, ou continuer.');
        this._render();
      }
    }
    // rafraîchir chaque minute (ligne « maintenant », invitation du soir)
    const min = new Date().getMinutes();
    if (min !== this._lastMin) { this._lastMin = min; if (this._lastMinInit && !this._sheet) this._scheduleRender(); this._lastMinInit = true; }
  }

  /* ---------- découpage IA (optionnel) ---------- */
  async _aiSplit(uid) {
    if (!this._config.ai_task_entity || !this._sheet) return;
    const inForm = this._sheet.type === 'form';
    const f = inForm ? this._sheet.form : null;
    const t = inForm ? { summary: f.summary.trim(), notes: f.notes } : normItem(this._raw(uid));
    if (!t.summary) { this._toast('Donne d’abord un petit nom à ta tâche'); return; }
    this._sheet.aiBusy = true; this._render();
    try {
      const res = await this._hass.callService('ai_task', 'generate_data', {
        entity_id: this._config.ai_task_entity,
        task_name: 'Découper une tâche',
        instructions: `Découpe la tâche « ${t.summary} » ${t.notes ? `(${t.notes}) ` : ''}en 3 à 7 petites étapes concrètes et faciles à démarrer, pour une personne neurodivergente. Réponds uniquement avec une étape par ligne, sans numéro ni puce, chaque étape en moins de 8 mots, en français.`,
      }, undefined, false, true);
      const txt = (res && res.response && res.response.data) || '';
      const steps = String(txt).split('\n').map((l) => l.replace(/^[\s\-*•\d.)]+/, '').trim()).filter(Boolean).slice(0, 8);
      if (steps.length && inForm) f.s.push(...steps.map((n) => ({ n })));
      else if (steps.length) this._update(uid, { meta: { s: [...t.s, ...steps.map((n) => ({ n }))] } });
      else this._toast("L'IA n'a rien proposé, essaie de reformuler la tâche");
    } catch (e) { this._toast("Le découpage n'a pas marché"); }
    if (this._sheet) this._sheet.aiBusy = false;
    this._render();
  }

  /* ---------- interactions ---------- */
  _stockIsOpen() { return this._ui.focus ? this._ui.soloStock : this._ui.stockOpen; }
  _setStock(open) {
    if (this._ui.focus) this._ui.soloStock = open;
    else { this._ui.stockOpen = open; lsSet(this._k + 'stockOpen', open); }
  }

  _onClick(e) {
    const a = e.target.closest('[data-act]');
    if (this._justDragged) return;
    if (!a) {
      const task = e.target.closest('.task[data-uid]');
      if (task && !task.classList.contains('ghost')) { this._sheet = { type: 'task', uid: task.dataset.uid, day: task.dataset.day || null }; this._render(); }
      return;
    }
    const act = a.dataset.act, uid = a.dataset.uid, v = a.dataset.v, day = a.dataset.day || null;
    const f = this._sheet && this._sheet.form;
    const today = ymd(new Date());
    switch (act) {
      case 'toggle': this._toggleDone(uid, day); break;
      case 'focus':
        this._ui.focus = !this._ui.focus; lsSet(this._k + 'focus', this._ui.focus);
        this._ui.soloStock = false; this._firstScroll = true; this._render(); break;
      case 'stock': this._setStock(!this._stockIsOpen()); this._render(); break;
      case 'stock-open': this._setStock(true); this._scrollStock = true; this._render(); break;
      case 'rt-open': this._ui.rtOpen = !this._ui.rtOpen; this._render(); break;
      case 'preset': this._ui.preset = this._ui.preset === v ? null : v; this._render(); break;
      case 'tagf': {
        const cur = this._ui.tagFilter[v];
        if (!cur) this._ui.tagFilter[v] = 'with'; else if (cur === 'with') this._ui.tagFilter[v] = 'without'; else delete this._ui.tagFilter[v];
        this._render(); break;
      }
      case 'moref': this._ui.moreF = !this._ui.moreF; this._render(); break;
      case 'clearf': this._ui.preset = null; this._ui.tagFilter = {}; this._render(); break;
      case 'close': this._sheet = null; this._render(); break;
      case 'plan': this._sheet = null; this._plan(uid, v || null); this._toast(v ? `🗓️ Prévu ${this._dayLabel(v).toLowerCase()}` : '🧺 Rangée dans la réserve'); break;
      case 'done': this._toggleDone(uid, day); this._sheet = null; this._render(); break;
      case 'skip': this._skip(uid, day, false); this._sheet = null; this._render(); break;
      case 'unskip': this._skip(uid, day, true); this._sheet = null; this._render(); break;
      case 'del': if (this._sheet.confirmDel) { this._remove(uid); this._sheet = null; } else { this._sheet.confirmDel = true; } this._render(); break;
      case 'edit': this._openForm(uid); break;
      case 'new': this._openForm(null, v, a.dataset.rt === '1'); break;
      /* formulaire */
      case 'f-dur': f.d = Number(v); f.dAuto = false; this._render(); break;
      case 'f-dauto': f.dAuto = true; this._render(); break;
      case 'f-u': f.u = !f.u; this._render(); break;
      case 'f-i': f.i = !f.i; this._render(); break;
      case 'f-tag': f.t = f.t.includes(v) ? f.t.filter((x) => x !== v) : [...f.t, v]; this._render(); break;
      case 'f-day': f.day = v || null; this._render(); break;
      case 'f-rep': f.r = v || null; this._render(); break;
      case 'f-wd': { const n = Number(v); f.wd = f.wd.includes(n) ? f.wd.filter((x) => x !== n) : [...f.wd, n]; this._render(); break; }
      case 'f-mom': f.m = v || null; this._render(); break;
      case 'f-sadd': this._formAddStep(); break;
      case 'f-sdel': f.s.splice(Number(v), 1); this._render(); break;
      case 'f-sup': case 'f-sdown': {
        const i = Number(v), j = act === 'f-sup' ? i - 1 : i + 1;
        if (j >= 0 && j < f.s.length) { [f.s[i], f.s[j]] = [f.s[j], f.s[i]]; this._render(); }
        break;
      }
      case 'f-save': this._saveForm(); break;
      /* étapes */
      case 'sub-open': {
        const key = `${uid}|${day || ''}`;
        if (this._ui.openSubs.has(key)) this._ui.openSubs.delete(key); else this._ui.openSubs.add(key);
        this._render(); break;
      }
      case 'sub-toggle': this._toggleStep(uid, Number(v), day); break;
      case 'sub-del': { const t = normItem(this._raw(uid)); this._update(uid, { meta: { s: t.s.filter((_, i) => i !== Number(v)) } }); break; }
      case 'sub-add': {
        const inp = this.shadowRoot.querySelector('.sub-input'); const n = inp && inp.value.trim();
        if (n) { const t = normItem(this._raw(uid)); inp.value = ''; this._update(uid, { meta: { s: [...t.s, { n }] } }); }
        break;
      }
      case 'all-done': this._allDone = null; this._toggleDone(uid, day); if (this._sheet && this._sheet.type === 'task') this._sheet = null; this._render(); break;
      case 'all-no': this._allDone = null; this._toast('👍 Comme tu veux'); this._render(); break;
      case 'ai': this._aiSplit(uid); break;
      /* minuteur */
      case 'timer': this._startTimer(uid, Number(v), day, a.dataset.step); break;
      case 'step-next': {
        const tm = this._timer; if (!tm) break;
        tm.step = null; lsSet(this._k + 'timer', tm);
        this._toggleStep(tm.uid, Number(v), tm.day);
        break;
      }
      case 't-pause': this._pauseTimer(); break;
      case 't-stop': this._stopTimer(); break;
      case 't-more': if (this._timer) { this._timer.dur += 5 * 60000; this._timer.rang = false; lsSet(this._k + 'timer', this._timer); this._render(); } break;
      case 'eve-go': {
        lsSet(this._k + 'eve', today);
        this._ui.focus = false; this._ui.stockOpen = true; lsSet(this._k + 'focus', false); lsSet(this._k + 'stockOpen', true);
        this._scrollTo = ymd(addDays(new Date(), 1)); this._render(); break;
      }
      case 'eve-no': lsSet(this._k + 'eve', today); this._toast('🌙 Repose-toi bien'); this._render(); break;
      case 'pick': {
        const m = this._model();
        const rts = (m.byDay[today] ? m.byDay[today].routines : []).filter((t) => !t.done);
        const pool = [...this._filteredStock(m.stock), ...rts];
        const small = pool.filter((t) => (t.dur || 15) <= 20);
        const src = small.length ? small : pool;
        if (!src.length) { this._toast('Rien à proposer pour l’instant 🌿'); break; }
        const top = Math.min(...src.map(prioScore));
        const best = src.filter((t) => prioScore(t) === top);
        const pick = best[Math.floor(Math.random() * best.length)];
        this._sheet = { type: 'task', uid: pick.uid, day: pick.rt ? today : null, suggested: true }; this._render(); break;
      }
      default: break;
    }
  }

  _onInput(e) {
    const f = this._sheet && this._sheet.form;
    if (!f) return;
    const k = e.target.dataset.f, i = Number(e.target.dataset.i);
    if (k === 'summary') f.summary = e.target.value;
    if (k === 'notes') f.notes = e.target.value;
    if (k === 'dmin') { f.d = Number(e.target.value) || 0; f.dAuto = false; }
    if (k === 'newstep') f.newStep = e.target.value;
    if (k === 'step-n' && f.s[i]) f.s[i].n = e.target.value;
    if (k === 'step-d' && f.s[i]) { const n = Number(e.target.value) || 0; if (n) f.s[i].d = n; else delete f.s[i].d; }
  }

  _onKey(e) {
    if (e.key !== 'Enter' || !e.target.dataset) return;
    if (e.target.dataset.f === 'newstep') { e.preventDefault(); this._formAddStep(); }
    else if (e.target.classList.contains('sub-input')) {
      e.preventDefault();
      const b = this.shadowRoot.querySelector('[data-act="sub-add"]'); if (b) b.click();
    }
  }

  _formAddStep() {
    const f = this._sheet && this._sheet.form; if (!f) return;
    const n = (f.newStep || '').trim();
    if (!n) return;
    f.s.push({ n }); f.newStep = '';
    this._render();
    const inp = this.shadowRoot.querySelector('[data-f="newstep"]'); if (inp) inp.focus({ preventScroll: true });
  }

  _openForm(uid, day, routine) {
    const t = uid ? normItem(this._raw(uid)) : null;
    const rep = (r) => ({ r: r === 'd' ? 'd' : r ? 'w' : null, wd: Array.isArray(r) ? [...r] : [] });
    this._sheet = {
      type: 'form', uid,
      form: t ? { summary: t.summary, notes: t.notes, d: t.d || 15, dAuto: !t.d, u: t.u, i: t.i, t: [...t.t], day: t.done ? null : t.day,
        ...rep(t.r), m: t.m, s: t.s.map((x) => ({ ...x })), newStep: '', wasRt: t.rt }
        : { summary: '', notes: '', d: 15, dAuto: true, u: false, i: false, t: [], day: routine ? null : (day || null),
          r: routine ? 'd' : null, wd: [], m: null, s: [], newStep: '', wasRt: false },
    };
    this._render();
    setTimeout(() => { const i = this.shadowRoot.querySelector('[data-f="summary"]'); if (i && !uid) i.focus(); }, 50);
  }

  _saveForm() {
    const s = this._sheet, f = s.form;
    if (!f.summary.trim()) { this._toast('Donne un petit nom à ta tâche'); return; }
    if (f.r === 'w' && !f.wd.length) { this._toast('Choisis au moins un jour pour la répétition'); return; }
    if ((f.newStep || '').trim()) f.s.push({ n: f.newStep.trim() });
    const r = f.r === 'd' ? 'd' : f.r === 'w' ? (f.wd.length === 7 ? 'd' : [...f.wd].sort()) : null;
    const changedKind = !!r !== !!f.wasRt;
    const steps = f.s.filter((x) => x.n && x.n.trim()).map((x) => {
      const o = { n: x.n.trim() };
      if (x.d) o.d = x.d;
      if (x.ok && !changedKind) o.ok = x.ok; // en changeant de type, les étapes repartent décochées
      return o;
    });
    const auto = f.dAuto && stepsSum(steps) > 0;
    const meta = { d: auto ? 0 : f.d, u: f.u, i: f.i, t: f.t, s: steps, r, m: r ? f.m : null };
    if (r) { meta.day = null; meta.done = null; if (!f.wasRt) meta.h = null; }
    else { meta.day = f.day; meta.h = null; }
    if (s.uid) {
      const ch = { summary: f.summary, notes: f.notes, meta };
      if (r && !f.wasRt) ch.done = false; // une routine ne passe jamais à « terminé » dans HA
      this._update(s.uid, ch);
      if (changedKind) this._toast(r ? '🔁 C’est maintenant une routine' : '🌱 Ce n’est plus une routine');
    } else { this._add(f.summary.trim(), meta, f.notes); this._toast(r ? '🔁 Routine ajoutée' : '🌱 Ajoutée'); }
    this._sheet = null;
    this._render();
  }

  /* glisser-déposer : appui long au doigt, glisser direct à la souris */
  _onPointerDown(e) {
    const el = e.target.closest('.task[data-uid]');
    if (!el || e.target.closest('[data-act]') || el.classList.contains('ghost') || (e.button && e.button > 0)) return;
    const mouse = e.pointerType === 'mouse';
    this._press = { el, uid: el.dataset.uid, day: el.dataset.day || null, x: e.clientX, y: e.clientY, mouse };
    if (!mouse) this._press.timer = setTimeout(() => this._startDrag(this._press.x, this._press.y), 380);
    window.addEventListener('pointermove', this._onPointerMove, { passive: false });
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
  }

  _onPointerMove(e) {
    if (this._drag) { e.preventDefault(); this._moveDrag(e.clientX, e.clientY); return; }
    const p = this._press; if (!p) return;
    const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (p.mouse && dist > 6) this._startDrag(e.clientX, e.clientY);
    else if (!p.mouse && dist > 10) { clearTimeout(p.timer); this._endPress(); }
  }

  _onPointerUp(e) {
    if (this._drag) this._drop();
    this._endPress();
  }

  _endPress() {
    if (this._press) clearTimeout(this._press.timer);
    this._press = null;
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
  }

  _startDrag(x, y) {
    const p = this._press; if (!p || this._drag) return;
    const root = this.shadowRoot.querySelector('.wrap');
    const r = p.el.getBoundingClientRect(), rr = root.getBoundingClientRect();
    const ghost = p.el.cloneNode(true);
    ghost.classList.add('ghost');
    ghost.style.width = r.width + 'px';
    root.appendChild(ghost);
    p.el.classList.add('dragging');
    root.classList.add('is-dragging');
    this._drag = { uid: p.uid, from: p.day, ghost, ox: x - r.left, oy: y - r.top, rr, x, y, target: null };
    if (navigator.vibrate) navigator.vibrate(15);
    this._moveDrag(x, y);
    const loop = () => { if (!this._drag) return; this._autoScroll(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  _moveDrag(x, y) {
    const d = this._drag;
    d.x = x; d.y = y;
    const rr = this.shadowRoot.querySelector('.wrap').getBoundingClientRect();
    d.ghost.style.transform = `translate(${x - rr.left - d.ox}px, ${y - rr.top - d.oy}px) rotate(-2deg)`;
    const hit = this.shadowRoot.elementFromPoint ? this.shadowRoot.elementFromPoint(x, y) : null;
    const tgt = hit && hit.closest ? hit.closest('[data-drop]') : null;
    if (tgt !== d.target) {
      if (d.target) d.target.classList.remove('over');
      if (tgt) tgt.classList.add('over');
      d.target = tgt;
    }
  }

  _autoScroll() {
    const d = this._drag, tl = this.shadowRoot.querySelector('.timeline');
    if (!d || !tl) return;
    const r = tl.getBoundingClientRect();
    if (d.y < r.top || d.y > r.bottom) return;
    if (d.x < r.left + 36) tl.scrollLeft -= 9;
    else if (d.x > r.right - 36) tl.scrollLeft += 9;
  }

  _drop() {
    const d = this._drag; if (!d) return;
    const tgt = d.target;
    d.ghost.remove();
    this.shadowRoot.querySelectorAll('.dragging,.over').forEach((x) => x.classList.remove('dragging', 'over'));
    const root = this.shadowRoot.querySelector('.wrap'); if (root) root.classList.remove('is-dragging');
    this._drag = null;
    this._justDragged = true; setTimeout(() => { this._justDragged = false; }, 80);
    const it = this._raw(d.uid);
    if (tgt && it && normItem(it).rt) {
      // une routine revient toute seule : on ne la déplace pas
      if (!(tgt.dataset.drop === 'day' && tgt.dataset.day === d.from)) this._toast('🔁 C’est une routine, elle revient toute seule. Pour changer ses jours : ouvre-la, puis ✏️ Modifier.');
    } else if (tgt && it) {
      const t = normItem(it);
      if (tgt.dataset.drop === 'day' && tgt.dataset.day !== ymd(addDays(new Date(), -1))) {
        if (t.day !== tgt.dataset.day || t.done) { this._plan(d.uid, tgt.dataset.day); if (navigator.vibrate) navigator.vibrate(10); }
      } else if (tgt.dataset.drop === 'stock' && !t.done) this._plan(d.uid, null);
    }
    if (this._pendingRender) this._render();
  }

  _scheduleRender() { if (this._drag) { this._pendingRender = true; return; } this._render(); }

  _toast(msg) {
    this._toastMsg = msg;
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => { this._toastMsg = null; const t = this.shadowRoot.querySelector('.toast'); if (t) t.classList.remove('show'); }, Math.max(2600, msg.length * 55));
    const t = this.shadowRoot.querySelector('.toast');
    if (t) { t.textContent = msg; t.classList.add('show'); }
  }

  /* ---------- rendu ---------- */
  _dayLabel(k) {
    const now = new Date();
    if (k === ymd(now)) return "Aujourd'hui";
    if (k === ymd(addDays(now, 1))) return 'Demain';
    if (k === ymd(addDays(now, -1))) return 'Hier';
    const d = parseYmd(k);
    return JD_DAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase());
  }

  _tagChips(t) {
    return t.t.slice(1).map((id) => this._tagMap[id]).filter(Boolean).map((g) => `<span class="mini" title="${esc(g.label)}">${g.icon}</span>`).join('');
  }

  _momentOf(t) { return JD_MOMENTS.find((x) => x.id === t.m) || null; }

  _allDoneHtml(t) {
    const dAttr = t.rday ? ` data-day="${t.rday}"` : '';
    return `<div class="alldone"><span>🎉 Tout est coché ! On la marque comme faite ?</span>
      <span class="ad-btns"><button class="btn" data-act="all-done" data-uid="${esc(t.uid)}"${dAttr}>✓ Oui</button><button class="linkbtn" data-act="all-no">Pas encore</button></span></div>`;
  }

  /* opts.compact : carte d'hier · opts.list : liste « Mes routines » */
  _taskHtml(t, opts = {}) {
    const g = this._tagMap[t.t[0]];
    const col = g ? g.color : '#D8D2E8';
    const frac = Math.min(1, (t.dur || 0) / 60);
    const dAttr = t.rday ? ` data-day="${t.rday}"` : '';
    const key = `${t.uid}|${t.rday || ''}`;
    const nOk = t.s.filter((x) => stepOk(t, x)).length;
    const canOpen = t.s.length && !opts.compact && !opts.list;
    const open = canOpen && this._ui.openSubs.has(key);
    const subs = canOpen
      ? `<button class="subs${open ? ' open' : ''}" data-act="sub-open" data-uid="${esc(t.uid)}"${dAttr} aria-expanded="${open}" aria-label="${open ? 'Replier' : 'Déplier'} les étapes">
          <span>${nOk}/${t.s.length}</span><i class="sbar"><i style="width:${Math.round((nOk / t.s.length) * 100)}%"></i></i><span class="schev">›</span></button>`
      : t.s.length && opts.list ? `<span class="subs">${t.s.length} étape${t.s.length > 1 ? 's' : ''}</span>` : '';
    const prio = t.u && t.i ? '<span class="prio">priorité</span>' : t.i ? '<span class="prio soft">important</span>' : t.u ? '<span class="prio soft">urgent</span>' : '';
    const mo = this._momentOf(t);
    const moment = t.rt && mo && !opts.list ? `<span class="mini" title="${esc(mo.label)}">${mo.icon}</span>` : '';
    const rep = opts.list ? `<span class="rep">${esc(repLabel(t.r))}${mo ? ` · ${mo.icon} ${esc(mo.label.toLowerCase())}` : ''}</span>` : '';
    const running = this._timerOn(t.uid, t.rday) ? ' running' : '';
    const steps = open ? `<div class="isteps">${t.s.map((x, i) => `<button class="step${stepOk(t, x) ? ' ok' : ''}" data-act="sub-toggle" data-uid="${esc(t.uid)}" data-v="${i}"${dAttr}>
        <span class="sbox">${stepOk(t, x) ? '✓' : ''}</span><span class="sn">${esc(x.n)}</span>${x.d ? `<span class="sd">${fmtDur(x.d)}</span>` : ''}</button>`).join('')}</div>` : '';
    const prompt = this._allDone === key && !t.done && !opts.list ? this._allDoneHtml(t) : '';
    const check = opts.list
      ? '<span class="rico" aria-hidden="true">🔁</span>'
      : `<button class="check" data-act="toggle" data-uid="${esc(t.uid)}"${dAttr} aria-label="${t.done ? 'Décocher' : 'Marquer comme fait'}">${t.done ? '✓' : ''}</button>`;
    return `<div class="task${t.done ? ' done' : ''}${running}${t.rt && !opts.list ? ' rt' : ''}" data-uid="${esc(t.uid)}"${dAttr} style="--c:${col}">
      <div class="trow">
        ${check}
        <div class="tbody">
          <div class="tname">${g ? `<span class="ticon">${g.icon}</span>` : ''}${esc(t.summary)}</div>
          ${opts.compact ? '' : `<div class="tmeta">${rep}${prio}${moment}${this._tagChips(t)}${subs}</div>`}
        </div>
        ${t.dur ? `<div class="dur" style="--p:${frac}"><i></i><span>${fmtDur(t.dur)}</span></div>` : ''}
      </div>
      ${steps}${prompt}
    </div>`;
  }

  /* le texte d'une journée vide propose toujours une action visible à l'écran */
  _emptyHint(isT, m) {
    const tail = isT ? ', ou laisse la journée respirer.' : '';
    if (!this._stockIsOpen()) return `Ouvre la réserve pour choisir une tâche${tail}<br><button class="linkbtn emptybtn" data-act="stock-open">🧺 Ouvrir la réserve</button>`;
    if (m.stock.length) return `Glisse une tâche ici${tail}`;
    return `Ajoute une tâche avec ＋${tail}`;
  }

  _dayHtml(k, m, i) {
    const day = m.byDay[k];
    const isY = k < m.today, isT = k === m.today;
    const d = parseYmd(k);
    const dateS = `${JD_DAYS_S[d.getDay()]} ${d.getDate()} ${JD_MONTHS_S[d.getMonth()]}`;
    const evMin = day.events.reduce((s, e) => s + e._min, 0);
    const all = [...day.routines, ...day.tasks];
    const tasksLeft = all.filter((t) => !t.done);
    const tMin = all.reduce((s, t) => s + (t.dur || 0), 0);
    const total = evMin + tMin;
    const cap = this._config.day_capacity_hours * 60;
    const ratio = cap ? total / cap : 0;
    let load = 'leger', msg = 'Journée légère 🌱';
    if (ratio > 1.1) { load = 'trop'; msg = 'C’est beaucoup… tu peux en déplacer une'; }
    else if (ratio > 0.85) { load = 'plein'; msg = 'Journée pleine, garde des pauses'; }
    else if (ratio > 0.45) { load = 'bien'; msg = 'Ça a l’air bien dosé'; }

    let nowLine = '';
    const evHtml = day.events.map((ev) => {
      const past = isT && ev._e < m.now;
      const soon = isT && ev._s > m.now && (ev._s - m.now) < 30 * 60000;
      const nowIn = isT && ev._s <= m.now && ev._e > m.now;
      return `<div class="ev${past ? ' past' : ''}${soon ? ' soon' : ''}${nowIn ? ' nowin' : ''}" style="--c:${ev._color}">
        <span class="evtime">${hhmm(ev._s)}</span>
        <span class="evname">${esc(ev.summary || 'Événement')}${ev.location ? ' <span class="evloc">📍</span>' : ''}</span>
        ${soon ? `<span class="evsoon">dans ${Math.round((ev._s - m.now) / 60000)} min</span>` : ''}
      </div>`;
    }).join('');
    const allDay = day.allDay.map((ev) => `<div class="allday" style="--c:${ev._color}">${esc(ev.summary || '')}</div>`).join('');

    if (isT) {
      const endH = this._config.day_end_hour;
      const end = new Date(m.now); end.setHours(endH, 0, 0, 0);
      const left = (end - m.now) / 60000;
      nowLine = left > 0
        ? `<div class="nowline"><span>⏳ Il est ${hhmm(m.now)}, environ ${fmtDur(Math.round(left / 15) * 15)} avant ${endH} h${tasksLeft.length ? ` · ${fmtDur(tasksLeft.reduce((s, t) => s + (t.dur || 0), 0))} de tâches prévues` : ''}</span></div>`
        : `<div class="nowline"><span>🌙 La journée est finie, tout le reste peut attendre.</span></div>`;
    }

    let body, nDone = 0;
    if (isY) {
      const done = all.filter((t) => t.done);
      nDone = done.length;
      body = done.length ? done.map((t) => this._taskHtml(t, { compact: true })).join('') : '<div class="empty soft">Rien de coché, et c’est ok.</div>';
    } else {
      const rz = day.routines.length
        ? `<div class="rzone"><div class="rlabel">🔁 Routines</div>${day.routines.map((t) => this._taskHtml(t)).join('')}</div>` : '';
      body = rz + (day.tasks.length ? day.tasks.map((t) => this._taskHtml(t)).join('')
        : `<div class="empty${day.routines.length ? ' slim' : ''}">${this._emptyHint(isT, m)}</div>`);
    }

    const footer = isY
      ? `<footer><div class="total">${nDone || 'Aucune'} chose${nDone > 1 ? 's' : ''} faite${nDone > 1 ? 's' : ''} ✨</div></footer>`
      : `<footer>
          <div class="total">≈ ${fmtDur(total)}</div>
          <div class="split">${evMin ? `${fmtDur(evMin)} d’agenda · ` : ''}${fmtDur(tMin)} de tâches</div>
          <div class="bar ${load}"><i style="width:${Math.min(100, ratio * 100)}%"></i></div>
          ${total ? `<div class="loadmsg">${msg}</div>` : ''}
        </footer>`;

    return `<section class="day${isY ? ' past' : ''}${isT ? ' today' : ''}" data-drop="day" data-day="${k}">
      <header><span class="dname">${this._dayLabel(k)}</span><span class="ddate">${dateS}</span>
        ${!isY ? `<button class="addday" data-act="new" data-v="${k}" aria-label="Ajouter une tâche ce jour">＋</button>` : ''}</header>
      ${nowLine}${allDay}
      ${evHtml ? `<div class="agenda">${evHtml}</div>` : ''}
      <div class="tasks">${body}</div>
      ${footer}
    </section>`;
  }

  _stockHtml(m) {
    const open = this._stockIsOpen();
    const n = m.stock.length;
    const head = `<button class="stock-head" data-act="stock" data-drop="stock" aria-expanded="${open}">
        <span class="sh-ico">🧺</span>
        <span class="sh-txt"><b>La réserve</b><small>${open ? (n ? `${n} tâche${n > 1 ? 's' : ''} en attente, sans pression` : 'Vide pour l’instant') : 'Fermée pour ne pas encombrer la tête. Ouvre-la quand tu cherches une idée.'}</small></span>
        <span class="chev${open ? ' up' : ''}">›</span>
      </button>`;
    const actions = `<div class="stock-actions">
        <button class="btn soft" data-act="pick">🎲 Je ne sais pas par où commencer</button>
        <button class="btn ghostbtn" data-act="new">＋ Nouvelle tâche</button>
      </div>`;
    if (!open) return `<section class="stock">${head}${actions}</section>`;
    const list = this._filteredStock(m.stock);
    const hasF = this._ui.preset || Object.keys(this._ui.tagFilter).length;
    const presets = JD_PRESETS.map((p) => `<button class="chip${this._ui.preset === p.id ? ' on' : ''}" data-act="preset" data-v="${p.id}">${p.label}</button>`).join('');
    const tags = this._tags.map((g) => {
      const st = this._ui.tagFilter[g.id];
      return `<button class="chip tag ${st || ''}" style="--c:${g.color}" data-act="tagf" data-v="${g.id}">${st === 'without' ? '<s>' : ''}${g.icon} ${esc(g.label)}${st === 'without' ? '</s>' : ''}</button>`;
    }).join('');
    const groups = [
      ['À faire en premier', list.filter((t) => prioScore(t) === 0)],
      ['Important', list.filter((t) => prioScore(t) === 1)],
      ['Urgent', list.filter((t) => prioScore(t) === 2)],
      ['Quand tu veux', list.filter((t) => prioScore(t) === 3)],
    ].filter((g) => g[1].length);
    const nr = m.routines.length;
    const rtOpen = this._ui.rtOpen;
    const routines = `<div class="rtsec">
        <button class="rt-head" data-act="rt-open" aria-expanded="${rtOpen}"><span>🔁 <b>Mes routines</b> <small>${nr ? `${nr}` : 'aucune pour l’instant'}</small></span><span class="chev${rtOpen ? ' up' : ''}">›</span></button>
        ${rtOpen ? `<div class="rt-list">
          ${nr ? m.routines.map((t) => this._taskHtml(t, { list: true })).join('') : '<div class="empty soft">Une routine revient toute seule les jours choisis, sans s’accumuler.</div>'}
          <div><button class="btn ghostbtn" data-act="new" data-rt="1">＋ Nouvelle routine</button></div>
        </div>` : ''}
      </div>`;
    return `<section class="stock open">${head}
      ${actions}
      <div class="flabel">Listes toutes prêtes</div>
      <div class="chips">${presets}</div>
      ${this._ui.moreF || Object.keys(this._ui.tagFilter).length
        ? `<div class="flabel">Par étiquette <small>(1 appui : avec · 2 appuis : sans)</small> <button class="linkbtn" data-act="moref">masquer</button></div><div class="chips">${tags}</div>`
        : '<div class="flabel"><button class="linkbtn" data-act="moref">＋ Filtrer par étiquette</button></div>'}
      ${hasF ? '<div class="flabel"><button class="linkbtn" data-act="clearf">✕ Effacer les filtres</button></div>' : ''}
      <div class="stock-list" data-drop="stock">
        ${groups.length ? groups.map(([lbl, ts]) => `<div class="glabel">${lbl}</div>${ts.map((t) => this._taskHtml(t)).join('')}`).join('')
          : `<div class="empty">${n ? 'Aucune tâche ne correspond à ces filtres.' : 'Rien en réserve. Profite 🌿'}</div>`}
      </div>
      ${routines}
    </section>`;
  }

  _timerHtml() {
    const tm = this._timer; if (!tm) return '';
    const it = this._raw(tm.uid);
    let t = it ? normItem(it) : null;
    const day = tm.day || ymd(new Date());
    if (t && t.rt) t = routineOn(t, day);
    const dAttr = t && t.rt ? ` data-day="${day}"` : '';
    const left = this._timerLeft();
    const g = t && this._tagMap[t.t[0]];
    let steps = '';
    if (t && t.s.length) {
      const pinned = tm.step !== null && tm.step !== undefined && t.s[tm.step] && !stepOk(t, t.s[tm.step]) ? tm.step : -1;
      const cur = pinned >= 0 ? pinned : t.s.findIndex((x) => !stepOk(t, x));
      const remaining = t.s.filter((x) => !stepOk(t, x)).length;
      if (cur >= 0) {
        const x = t.s[cur];
        steps = `<div class="curstep">
          <div class="cs-k">Étape ${cur + 1} sur ${t.s.length}</div>
          <div class="cs-n">${esc(x.n)}${x.d ? ` <small>· ${fmtDur(x.d)}</small>` : ''}</div>
          <button class="btn" data-act="step-next" data-v="${cur}">${remaining > 1 ? '✓ Étape suivante' : '✓ Dernière étape faite'}</button>
        </div>`;
      } else steps = '<div class="cs-all">🎉 Toutes les étapes sont faites !</div>';
      steps += `<div class="tsteps dim">${t.s.map((x, i) => (i === cur ? '' : `<button class="step${stepOk(t, x) ? ' ok' : ''}" data-act="sub-toggle" data-uid="${esc(t.uid)}" data-v="${i}"${dAttr}><span class="sbox">${stepOk(t, x) ? '✓' : ''}</span>${esc(x.n)}</button>`)).join('')}</div>`;
    }
    return `<section class="focusbox" style="--c:${g ? g.color : '#C9B4F2'}">
      <div class="ring" style="--p:${1 - left / tm.dur}"><div class="ring-in"><div class="ring-time">${Math.floor(left / 60000)}:${z2(Math.floor((left % 60000) / 1000))}</div><div class="ring-lbl">${tm.paused ? 'en pause' : left <= 0 ? 'terminé' : 'restant'}</div></div></div>
      <div class="fb-main">
        <div class="fb-k">En ce moment</div>
        <div class="fb-name">${g ? g.icon + ' ' : ''}${esc(t ? t.summary : 'Tâche')}</div>
        ${steps}
        <div class="fb-btns">
          ${t && !t.done ? `<button class="btn${t.s.length && t.s.some((x) => !stepOk(t, x)) ? ' soft' : ''}" data-act="toggle" data-uid="${esc(t.uid)}"${dAttr}>✓ Fini</button>` : ''}
          <button class="btn soft" data-act="t-pause">${tm.paused ? '▶ Reprendre' : '⏸ Pause'}</button>
          <button class="btn soft" data-act="t-more">+5 min</button>
          <button class="btn ghostbtn" data-act="t-stop">Arrêter</button>
        </div>
      </div>
    </section>`;
  }

  _sheetHtml(m) {
    const s = this._sheet; if (!s) return '';
    let inner = '';
    const dayChips = (cur, act, uid) => {
      const ks = m.keys.filter((k) => k >= m.today);
      return ks.map((k) => `<button class="chip${cur === k ? ' on' : ''}" data-act="${act}" ${uid ? `data-uid="${esc(uid)}"` : ''} data-v="${k}">${k === m.today ? "Aujourd'hui" : k === ymd(addDays(m.now, 1)) ? 'Demain' : (() => { const d = parseYmd(k); return `${JD_DAYS_S[d.getDay()]} ${d.getDate()}`; })()}</button>`).join('')
        + `<button class="chip${!cur ? ' on' : ''}" data-act="${act}" ${uid ? `data-uid="${esc(uid)}"` : ''} data-v="">🧺 Réserve</button>`;
    };
    if (s.type === 'task') {
      const it = this._raw(s.uid);
      if (!it) { this._sheet = null; return ''; }
      const base = normItem(it);
      const day = s.day || m.today;
      const t = base.rt ? routineOn(base, day) : base;
      const dAttr = t.rt ? ` data-day="${day}"` : '';
      const uidA = `data-uid="${esc(t.uid)}"`;
      const skipped = t.rt && base.h[day] === 0;
      const planned = !t.rt || occursOn(base, day);
      const mo = this._momentOf(t);
      const tags = t.t.map((id) => this._tagMap[id]).filter(Boolean).map((g) => `<span class="pill" style="--c:${g.color}">${g.icon} ${esc(g.label)}</span>`).join('');
      const key = `${t.uid}|${t.rt ? day : ''}`;
      const subs = `<div class="flabel">Petites étapes${t.rt ? ' <small>(décochées chaque jour)</small>' : ''}</div>
        <div class="subs-list">${t.s.map((x, i) => `<div class="subrow">
          <button class="step${stepOk(t, x) ? ' ok' : ''}" data-act="sub-toggle" ${uidA} data-v="${i}"${dAttr}><span class="sbox">${stepOk(t, x) ? '✓' : ''}</span><span class="sn">${esc(x.n)}</span>${x.d ? `<span class="sd">${fmtDur(x.d)}</span>` : ''}</button>
          ${!t.done && !stepOk(t, x) ? `<button class="x play" data-act="timer" ${uidA} data-v="${x.d || 10}" data-step="${i}"${dAttr} aria-label="Minuteur sur cette étape" title="Minuteur sur cette étape">▶</button>` : ''}
          <button class="x" data-act="sub-del" ${uidA} data-v="${i}" aria-label="Supprimer l'étape">×</button></div>`).join('')}</div>
        ${this._allDone === key && !t.done ? this._allDoneHtml({ ...t, rday: t.rt ? day : null }) : ''}
        <div class="subadd"><input class="sub-input" placeholder="Ajouter une étape…" /><button class="btn soft" data-act="sub-add" ${uidA}>Ajouter</button></div>
        ${this._config.ai_task_entity ? `<button class="btn soft wide" data-act="ai" ${uidA} ${s.aiBusy ? 'disabled' : ''}>${s.aiBusy ? '✨ Je réfléchis…' : '✨ Découpe-moi ça en petites étapes'}</button>` : ''}`;
      const fdur = t.dur || 25;
      const canDo = !t.done && !skipped && planned;
      let acts;
      if (t.rt) {
        acts = skipped
          ? `<button class="btn" data-act="unskip" ${uidA}${dAttr}>↺ Finalement, je la garde</button>`
          : planned ? `<button class="btn" data-act="done" ${uidA}${dAttr}>${t.done ? '↺ Pas faite' : '✓ Fait'}</button>
             ${!t.done && day >= m.today ? `<button class="btn soft" data-act="skip" ${uidA}${dAttr}>🙅 ${day === m.today ? 'Pas aujourd’hui' : 'Pas ce jour-là'}</button>` : ''}` : '';
      } else acts = `<button class="btn" data-act="done" ${uidA}>${t.done ? '↺ Pas finie' : '✓ Fait'}</button>`;
      inner = `
        ${s.suggested ? `<div class="suggest">${t.rt ? 'Et si tu commençais par cette routine ?' : 'Et si tu commençais par celle-ci ? Petite et utile.'}</div>` : ''}
        <div class="sh-title">${esc(t.summary)}</div>
        <div class="sh-meta">${t.rt ? `<span class="pill">🔁 ${esc(repLabel(t.r))}${mo ? ` · ${mo.icon} ${esc(mo.label.toLowerCase())}` : ''}</span>` : ''}${t.dur ? `<span class="pill">⏱ ${fmtDur(t.dur)}${t.dAuto ? ' (somme des étapes)' : ''}</span>` : ''}${t.u ? '<span class="pill">⚡ urgent</span>' : ''}${t.i ? '<span class="pill">⭐ important</span>' : ''}${tags}</div>
        ${t.notes ? `<div class="notes">${esc(t.notes)}</div>` : ''}
        ${t.rt ? `<div class="rinfo">${skipped ? `Mise de côté ${day === m.today ? 'aujourd’hui' : 'ce jour-là'}, sans souci. ` : !planned ? `Pas prévue ${day === m.today ? 'aujourd’hui' : 'ce jour-là'}. ` : day !== m.today ? `Pour ${this._dayLabel(day).toLowerCase()}. ` : ''}Elle revient toute seule les jours choisis. Pour les changer : ✏️ Modifier.</div>` : ''}
        ${!t.rt && !t.done ? `<div class="flabel">Quand ?</div><div class="chips">${dayChips(t.day && t.day >= m.today ? t.day : null, 'plan', t.uid)}</div>` : ''}
        ${canDo ? `<div class="flabel">Se concentrer</div><div class="chips">
            <button class="chip focuschip" data-act="timer" ${uidA} data-v="${fdur}"${dAttr}>▶ ${fmtDur(fdur)}</button>
            ${[10, 25, 45].filter((x) => x !== fdur).map((x) => `<button class="chip" data-act="timer" ${uidA} data-v="${x}"${dAttr}>${x} min</button>`).join('')}
          </div>` : ''}
        ${subs}
        <div class="sh-actions">
          ${acts}
          <button class="btn soft" data-act="edit" ${uidA}>✏️ Modifier</button>
          <button class="btn ${s.confirmDel ? 'danger' : 'ghostbtn'}" data-act="del" ${uidA}>${s.confirmDel ? 'Vraiment supprimer ?' : '🗑'}</button>
        </div>`;
    } else if (s.type === 'form') {
      const f = s.form;
      const sum = stepsSum(f.s);
      const autoOn = f.dAuto && sum > 0;
      const stepRows = f.s.map((x, i) => `<div class="frow">
          <input class="field sm" data-f="step-n" data-i="${i}" value="${esc(x.n)}" aria-label="Étape ${i + 1}" />
          <label class="chip minin sm"><input type="number" min="1" max="600" data-f="step-d" data-i="${i}" value="${x.d || ''}" placeholder="–" aria-label="Durée de l'étape en minutes" /> min</label>
          <button class="x" data-act="f-sup" data-v="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button>
          <button class="x" data-act="f-sdown" data-v="${i}" ${i === f.s.length - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button>
          <button class="x" data-act="f-sdel" data-v="${i}" aria-label="Supprimer l'étape">×</button>
        </div>`).join('');
      const kind = f.r ? 'routine' : 'tâche';
      inner = `
        <div class="sh-title">${s.uid ? `Modifier la ${kind}` : `Nouvelle ${kind}`}</div>
        <input class="field" data-f="summary" placeholder="Quoi ? (ex. rentrer du bois)" value="${esc(f.summary)}" />
        <div class="flabel">Durée à peu près</div>
        <div class="chips">${sum ? `<button class="chip${autoOn ? ' on' : ''}" data-act="f-dauto">Σ Somme des étapes · ${fmtDur(sum)}</button>` : ''}
          ${JD_DURATIONS.map((d) => `<button class="chip${!autoOn && f.d === d ? ' on' : ''}" data-act="f-dur" data-v="${d}">${fmtDur(d)}</button>`).join('')}
          <label class="chip minin"><input type="number" min="1" max="600" data-f="dmin" value="${autoOn || JD_DURATIONS.includes(f.d) ? '' : f.d}" placeholder="autre" /> min</label></div>
        ${sum ? `<div class="fnote">${autoOn ? `La durée est la somme des étapes (${fmtDur(sum)}).` : `Durée fixée à la main : elle passe avant la somme des étapes (${fmtDur(sum)}).`}</div>` : ''}
        <div class="flabel">Étapes <small>(facultatif, une durée par étape si tu veux)</small></div>
        <div class="fsteps">${stepRows}</div>
        <div class="subadd"><input class="field" data-f="newstep" placeholder="${f.s.length ? 'Étape suivante…' : 'Première petite étape…'}" value="${esc(f.newStep)}" /><button class="btn soft" data-act="f-sadd">Ajouter</button></div>
        ${this._config.ai_task_entity ? `<button class="btn soft wide" data-act="ai" ${s.uid ? `data-uid="${esc(s.uid)}"` : ''} ${s.aiBusy ? 'disabled' : ''}>${s.aiBusy ? '✨ Je réfléchis…' : '✨ Découpe-moi ça en petites étapes'}</button>` : ''}
        <div class="flabel">Ça presse ?</div>
        <div class="chips">
          <button class="chip${f.u ? ' on' : ''}" data-act="f-u">⚡ Urgent</button>
          <button class="chip${f.i ? ' on' : ''}" data-act="f-i">⭐ Important</button>
        </div>
        <div class="flabel">Étiquettes</div>
        <div class="chips">${this._tags.map((g) => `<button class="chip tag${f.t.includes(g.id) ? ' with' : ''}" style="--c:${g.color}" data-act="f-tag" data-v="${g.id}">${g.icon} ${esc(g.label)}</button>`).join('')}</div>
        <div class="flabel">Répétition</div>
        <div class="chips">
          <button class="chip${!f.r ? ' on' : ''}" data-act="f-rep" data-v="">Jamais</button>
          <button class="chip${f.r === 'd' ? ' on' : ''}" data-act="f-rep" data-v="d">Tous les jours</button>
          <button class="chip${f.r === 'w' ? ' on' : ''}" data-act="f-rep" data-v="w">Certains jours</button>
        </div>
        ${f.r === 'w' ? `<div class="chips wd">${JD_WEEK.map((n) => `<button class="chip${f.wd.includes(n) ? ' on' : ''}" data-act="f-wd" data-v="${n}">${JD_DAYS_S[n]}</button>`).join('')}</div>` : ''}
        ${f.r ? `<div class="flabel">Moment de la journée <small>(pour trier les routines)</small></div>
          <div class="chips"><button class="chip${!f.m ? ' on' : ''}" data-act="f-mom" data-v="">Sans préférence</button>
          ${JD_MOMENTS.map((x) => `<button class="chip${f.m === x.id ? ' on' : ''}" data-act="f-mom" data-v="${x.id}">${x.icon} ${x.label}</button>`).join('')}</div>`
        : `<div class="flabel">Quand ?</div><div class="chips">${dayChips(f.day, 'f-day')}</div>`}
        <div class="flabel">Notes</div>
        <textarea class="field" data-f="notes" rows="2" placeholder="Un détail, un lien…">${esc(f.notes)}</textarea>
        <div class="sh-actions"><button class="btn" data-act="f-save">${s.uid ? 'Enregistrer' : 'Ajouter'}</button><button class="btn ghostbtn" data-act="close">Annuler</button></div>`;
    }
    return `<div class="scrim" data-act="close"></div><div class="sheet" role="dialog"><div class="grab"></div>${inner}</div>`;
  }

  _render() {
    if (!this._config) return;
    if (this._drag) { this._pendingRender = true; return; }
    this._pendingRender = false;
    const sr = this.shadowRoot;
    const prevTl = sr.querySelector('.timeline');
    const prevScroll = prevTl ? prevTl.scrollLeft : null;
    const prevSheet = sr.querySelector('.sheet');
    const sheetScroll = prevSheet ? prevSheet.scrollTop : 0;
    const subVal = sr.querySelector('.sub-input') ? sr.querySelector('.sub-input').value : '';
    const ae = sr.activeElement;
    const keepFocus = ae && (ae.dataset && ae.dataset.f ? `[data-f="${ae.dataset.f}"]${ae.dataset.i !== undefined ? `[data-i="${ae.dataset.i}"]` : ''}` : ae.classList && ae.classList.contains('sub-input') ? '.sub-input' : null);
    const caret = keepFocus && typeof ae.selectionStart === 'number' ? ae.selectionStart : null;

    if (!document.getElementById('ddd-font')) {
      const l = document.createElement('link');
      l.id = 'ddd-font'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Nunito:wght@500;600;700;800;900&display=swap';
      document.head.appendChild(l);
    }

    let content;
    if (this._error) content = `<div class="err">${esc(this._error)}</div>`;
    else if (!this._hass || !this._loaded) content = '<div class="loading">Chargement en douceur…</div>';
    else {
      const m = this._model();
      const h = m.now.getHours();
      const hello = h < 6 ? 'Bonne nuit 🌙' : h < 12 ? 'Bonjour ☀️' : h < 18 ? 'Bel après-midi 🌤️' : 'Bonsoir 🌙';
      const tomorrow = ymd(addDays(m.now, 1));
      const showEve = !this._ui.focus && h >= this._config.evening_hour && lsGet(this._k + 'eve', null) !== m.today
        && m.byDay[tomorrow] && m.byDay[tomorrow].tasks.length === 0;
      const eve = showEve ? `<div class="eve">
          <div class="eve-txt"><b>🌙 Envie de préparer demain ?</b><span>Seulement si tu as l’énergie. Sinon, ça attendra très bien.</span></div>
          <div class="eve-btns"><button class="btn soft" data-act="eve-go">Préparer demain</button><button class="linkbtn" data-act="eve-no">Pas ce soir</button></div>
        </div>` : '';
      const keys = this._ui.focus ? [m.today] : m.keys;
      content = `
        <div class="top">
          <div><div class="hello">${hello}</div><div class="date">${JD_DAYS[m.now.getDay()].replace(/^./, (c) => c.toUpperCase())} ${m.now.getDate()} ${JD_MONTHS[m.now.getMonth()]}</div></div>
          <button class="pillbtn${this._ui.focus ? ' on' : ''}" data-act="focus">${this._ui.focus ? '🗓️ Voir les jours' : '☀️ Juste aujourd’hui'}</button>
        </div>
        ${this._timerHtml()}
        ${eve}
        <div class="timeline${this._ui.focus ? ' solo' : ''}">${keys.map((k, i) => this._dayHtml(k, m, i)).join('')}</div>
        ${this._stockHtml(m)}
        ${this._sheetHtml(m)}`;
    }

    sr.innerHTML = `<style>${JD_CSS}</style>
      <ha-card class="${this._dark ? 'dark' : ''}"><div class="wrap">${content}
      <div class="toast${this._toastMsg ? ' show' : ''}">${esc(this._toastMsg || '')}</div></div></ha-card>`;

    const tl = sr.querySelector('.timeline');
    if (tl) {
      const target = this._scrollTo || (this._firstScroll ? ymd(new Date()) : null);
      if (target) {
        const card = tl.querySelector(`[data-day="${target}"]`);
        if (card) requestAnimationFrame(() => {
          tl.scrollLeft = card.offsetLeft - (tl.clientWidth - card.clientWidth) / 2;
          if (this._scrollTo) card.classList.add('pulse');
        });
        this._scrollTo = null; this._firstScroll = false;
      } else if (prevScroll !== null) tl.scrollLeft = prevScroll;
    }
    if (this._scrollStock) {
      this._scrollStock = false;
      const st = sr.querySelector('.stock');
      if (st) requestAnimationFrame(() => st.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
    const sh = sr.querySelector('.sheet');
    if (sh && prevSheet) sh.scrollTop = sheetScroll;
    const si = sr.querySelector('.sub-input');
    if (si && subVal) si.value = subVal;
    if (keepFocus) {
      const el = sr.querySelector(keepFocus);
      if (el) { el.focus({ preventScroll: true }); if (caret !== null && el.setSelectionRange && el.type !== 'number') el.setSelectionRange(caret, caret); }
    }
  }
}

const JD_CSS = `
:host { display:block; }
ha-card { display:block; }
ha-card {
  --bg:#FBF7F1; --card:#FFFFFF; --ink:#2F2A3D; --mute:#8C869A; --line:#EEE8F3; --soft:#F4EFF9;
  --accent:#7C6BD6; --accent-soft:#ECE8FB; --ok:#7CC9A4; --mid:#F1C56B; --hi:#C98BB9;
  --shadow:0 2px 0 rgba(47,42,61,.04), 0 8px 24px rgba(47,42,61,.07);
  background:var(--bg); color:var(--ink); border-radius:28px; overflow:hidden; border:none;
  font-family:'Nunito', 'Quicksand', system-ui, -apple-system, sans-serif;
}
ha-card.dark {
  --bg:#1D1A25; --card:#2A2634; --ink:#F3EFF8; --mute:#A59FB3; --line:#3A3546; --soft:#332E40;
  --accent:#B3A6F5; --accent-soft:#3A3458; --shadow:0 8px 24px rgba(0,0,0,.25);
}
.wrap { position:relative; padding:18px 0 22px; -webkit-tap-highlight-color:transparent; }
button { font:inherit; color:inherit; cursor:pointer; border:none; background:none; }
.top { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:0 18px 12px; }
.hello { font-weight:900; font-size:22px; letter-spacing:-.2px; }
.date { color:var(--mute); font-weight:600; font-size:14px; }
.pillbtn { background:var(--card); box-shadow:var(--shadow); padding:9px 14px; border-radius:999px; font-weight:800; font-size:13px; white-space:nowrap; }
.pillbtn.on { background:var(--accent); color:#fff; }

/* timeline */
.timeline { display:flex; gap:12px; overflow-x:auto; scroll-snap-type:x mandatory; padding:6px 18px 14px; scrollbar-width:none; overscroll-behavior-x:contain; }
.timeline::-webkit-scrollbar { display:none; }
.timeline.solo { overflow:visible; }
.timeline.solo .day { flex-basis:100%; }
.day { box-sizing:border-box; flex:0 0 78%; max-width:380px; scroll-snap-align:center; background:var(--card); border-radius:24px; box-shadow:var(--shadow);
  padding:14px 14px 12px; display:flex; flex-direction:column; gap:8px; transition:transform .2s, box-shadow .2s, opacity .2s; min-height:220px; }
.timeline.solo .day { max-width:none; }
.day.today { background:linear-gradient(180deg, var(--accent-soft), var(--card) 120px); }
.day.past { opacity:.55; filter:saturate(.5); flex-basis:62%; }
.day header { display:flex; align-items:baseline; gap:8px; }
.dname { font-weight:900; font-size:19px; }
.today .dname { color:var(--accent); }
.ddate { color:var(--mute); font-size:13px; font-weight:700; flex:1; }
.addday { width:30px; height:30px; border-radius:50%; background:var(--soft); font-size:16px; font-weight:800; color:var(--mute); }
.nowline { font-size:12.5px; font-weight:700; color:var(--mute); background:var(--soft); border-radius:12px; padding:6px 10px; }
.allday { font-size:12.5px; font-weight:800; padding:4px 10px; border-radius:10px; background:color-mix(in srgb, var(--c) 35%, transparent); }
.agenda { display:flex; flex-direction:column; gap:5px; }
.ev { display:flex; align-items:center; gap:8px; font-size:13.5px; font-weight:700; padding:6px 10px; border-radius:12px;
  background:color-mix(in srgb, var(--c) 18%, transparent); border-left:4px solid var(--c); }
.ev.past { opacity:.45; }
.ev.nowin { box-shadow:0 0 0 2px var(--c); }
.ev.soon { background:color-mix(in srgb, var(--c) 32%, transparent); }
.evtime { font-variant-numeric:tabular-nums; color:var(--mute); font-weight:800; }
.evname { flex:1; min-width:0; }
.evsoon { font-size:11.5px; font-weight:900; background:var(--card); padding:2px 8px; border-radius:999px; white-space:nowrap; }
.tasks { display:flex; flex-direction:column; gap:7px; flex:1; }
.empty { border:2px dashed var(--line); border-radius:16px; padding:16px 12px; text-align:center; color:var(--mute); font-weight:700; font-size:13.5px; }
.empty.soft { border-style:solid; }
.day footer { border-top:1px solid var(--line); padding-top:9px; margin-top:2px; }
.total { font-weight:900; font-size:18px; }
.split { color:var(--mute); font-size:12.5px; font-weight:700; }
.bar { height:8px; background:var(--soft); border-radius:99px; margin-top:7px; overflow:hidden; }
.bar i { display:block; height:100%; border-radius:99px; background:var(--ok); transition:width .4s; }
.bar.plein i { background:var(--mid); } .bar.trop i { background:var(--hi); }
.loadmsg { font-size:12.5px; font-weight:700; color:var(--mute); margin-top:5px; }

/* tâches */
.task { display:block; padding:9px 10px; border-radius:16px; background:color-mix(in srgb, var(--c) 26%, var(--card));
  user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; touch-action:manipulation; cursor:grab; transition:opacity .2s, transform .15s; }
.trow { display:flex; align-items:center; gap:10px; }
.task:active { transform:scale(.985); }
.task.done { opacity:.55; }
.task.done .tname { text-decoration:line-through; text-decoration-thickness:2px; }
.task.running { box-shadow:0 0 0 2.5px var(--accent); }
.check { flex:0 0 auto; width:26px; height:26px; border-radius:50%; background:var(--card); border:2.5px solid color-mix(in srgb, var(--c) 80%, var(--ink) 20%);
  display:grid; place-items:center; font-weight:900; font-size:14px; color:#fff; }
.done .check { background:color-mix(in srgb, var(--c) 80%, var(--ink) 25%); }
.tbody { flex:1; min-width:0; }
.tname { font-weight:800; font-size:14.5px; line-height:1.25; overflow-wrap:anywhere; }
.ticon { margin-right:5px; }
.tmeta { display:flex; gap:4px; align-items:center; margin-top:2px; flex-wrap:wrap; }
.mini { font-size:12px; }
.prio { font-size:10.5px; font-weight:900; text-transform:uppercase; letter-spacing:.4px; background:var(--ink); color:var(--card); padding:1px 7px; border-radius:99px; }
.prio.soft { background:var(--card); color:var(--ink); }
.subs { display:inline-flex; align-items:center; gap:5px; font-size:11px; font-weight:900; color:var(--mute); background:var(--card); padding:2px 8px; border-radius:99px; }
button.subs { padding:3px 9px; min-height:22px; }
.sbar { display:block; width:30px; height:5px; border-radius:9px; background:var(--soft); overflow:hidden; }
.sbar i { display:block; height:100%; background:var(--ok); border-radius:9px; }
.schev { display:inline-block; transform:rotate(90deg); transition:transform .2s; font-size:13px; }
.subs.open .schev { transform:rotate(-90deg); }
.isteps { display:flex; flex-direction:column; gap:1px; margin:6px 0 0 36px; padding-top:5px; border-top:1px dashed color-mix(in srgb, var(--c) 60%, var(--line)); }
.isteps .step { font-size:13.5px; padding:5px 0; min-height:32px; }
.sn { flex:1; min-width:0; }
.sd { font-size:11px; font-weight:900; color:var(--mute); white-space:nowrap; }
.alldone { margin:8px 0 0; padding:9px 11px; border-radius:14px; background:var(--card); font-weight:800; font-size:13.5px; display:flex; flex-direction:column; gap:7px; animation:pop .45s cubic-bezier(.2,.9,.3,1.4); }
.ad-btns { display:flex; align-items:center; gap:12px; }
.ad-btns .btn { padding:7px 14px; font-size:13px; }
@keyframes pop { from { transform:scale(.9); opacity:0; } }
/* routines */
.rzone { display:flex; flex-direction:column; gap:5px; padding:7px; border-radius:18px; background:var(--soft); }
.rlabel { font-size:11.5px; font-weight:900; color:var(--mute); text-transform:uppercase; letter-spacing:.5px; padding:0 4px; }
.task.rt { padding:7px 9px; background:color-mix(in srgb, var(--c) 16%, var(--card)); }
.task.rt .tname { font-size:14px; }
.rico { flex:0 0 auto; width:26px; text-align:center; font-size:15px; }
.rep { font-size:11.5px; font-weight:800; color:var(--mute); }
.rtsec { margin-top:14px; border-top:1px solid var(--line); padding-top:6px; }
.rt-head { width:100%; display:flex; justify-content:space-between; align-items:center; padding:8px 2px; text-align:left; font-size:15px; }
.rt-head small { color:var(--mute); font-weight:700; font-size:12.5px; margin-left:4px; }
.rt-head .chev { font-size:22px; }
.rt-list { display:flex; flex-direction:column; gap:7px; padding:2px; }
.rinfo { margin-top:10px; font-size:13px; font-weight:700; color:var(--mute); }
.empty.slim { padding:9px 10px; font-size:12.5px; }
.emptybtn { margin-top:6px; font-size:13.5px; padding:4px 6px; }
.dur { flex:0 0 auto; display:flex; flex-direction:column; align-items:center; gap:2px; min-width:44px; }
.dur i { width:20px; height:20px; border-radius:50%; background:conic-gradient(color-mix(in srgb, var(--c) 70%, var(--ink) 30%) calc(var(--p) * 360deg), var(--card) 0); border:2px solid var(--card); }
.dur span { font-size:11px; font-weight:900; color:var(--mute); white-space:nowrap; }

/* glisser */
.is-dragging .task.dragging { opacity:.25; }
.is-dragging [data-drop] { outline:2px dashed transparent; transition:outline-color .15s, transform .15s; }
.is-dragging .day:not(.past) { outline-color:var(--line); }
[data-drop].over { outline:3px solid var(--accent) !important; transform:scale(1.015); }
.ghost { position:absolute; left:0; top:0; z-index:50; pointer-events:none; box-shadow:0 18px 40px rgba(47,42,61,.25); opacity:.97; }
.pulse { animation:pulse 1.2s ease 2; }
@keyframes pulse { 50% { box-shadow:0 0 0 5px var(--accent-soft), var(--shadow); } }

/* réserve */
.stock { margin:6px 18px 0; background:var(--card); border-radius:24px; box-shadow:var(--shadow); padding:6px 12px 12px; }
.stock-head { width:100%; display:flex; align-items:center; gap:12px; text-align:left; padding:8px 2px; border-radius:16px; }
.sh-ico { font-size:28px; }
.sh-txt { flex:1; display:flex; flex-direction:column; }
.sh-txt b { font-size:17px; font-weight:900; }
.sh-txt small { color:var(--mute); font-weight:700; font-size:12.5px; }
.chev { font-size:26px; color:var(--mute); transform:rotate(90deg); transition:transform .2s; }
.chev.up { transform:rotate(-90deg); }
.stock-actions { display:flex; gap:8px; flex-wrap:wrap; padding:2px 0 4px; }
.flabel { font-weight:900; font-size:12.5px; color:var(--mute); text-transform:uppercase; letter-spacing:.5px; margin:12px 2px 6px; }
.flabel small { text-transform:none; letter-spacing:0; font-weight:700; }
.chips { display:flex; gap:6px; flex-wrap:wrap; }
.chip { padding:7px 12px; border-radius:999px; background:var(--soft); font-weight:800; font-size:13px; }
.chip.on { background:var(--accent); color:#fff; }
.chip.tag.with { background:color-mix(in srgb, var(--c) 55%, var(--card)); box-shadow:inset 0 0 0 2px color-mix(in srgb, var(--c) 80%, var(--ink) 20%); }
.chip.tag.without { background:var(--card); box-shadow:inset 0 0 0 2px var(--line); color:var(--mute); }
.chip.focuschip { background:var(--accent); color:#fff; }
.minin { display:inline-flex; align-items:center; gap:4px; }
.minin input { width:52px; border:none; background:var(--card); border-radius:8px; padding:2px 6px; font:inherit; color:inherit; }
.stock-list { display:flex; flex-direction:column; gap:7px; margin-top:6px; border-radius:16px; padding:2px; }
.glabel { font-weight:900; font-size:13px; margin:8px 2px 0; }
.linkbtn { color:var(--accent); font-weight:800; text-decoration:underline; font-size:12.5px; text-transform:none; letter-spacing:0; }
.btn { padding:10px 16px; border-radius:999px; background:var(--accent); color:#fff; font-weight:900; font-size:14px; }
.btn.soft { background:var(--accent-soft); color:var(--ink); }
.btn.ghostbtn { background:transparent; box-shadow:inset 0 0 0 2px var(--line); color:var(--ink); }
.btn.danger { background:#D26A8E; }
.btn.wide { width:100%; margin-top:8px; }
.btn[disabled] { opacity:.6; }

/* invitation du soir */
.eve { margin:0 18px 10px; padding:12px 14px; border-radius:20px; background:linear-gradient(135deg, #3F3A6B, #6D5B9E); color:#fff; display:flex; flex-direction:column; gap:8px; }
.eve-txt { display:flex; flex-direction:column; gap:2px; }
.eve-txt span { opacity:.85; font-weight:600; font-size:13.5px; }
.eve-btns { display:flex; align-items:center; gap:12px; }
.eve .btn.soft { background:#fff; color:#3F3A6B; }
.eve .linkbtn { color:#fff; }

/* minuteur */
.focusbox { margin:0 18px 12px; padding:14px; border-radius:24px; background:color-mix(in srgb, var(--c) 30%, var(--card)); box-shadow:var(--shadow); display:flex; gap:14px; align-items:center; }
.ring { --p:0; flex:0 0 auto; width:108px; height:108px; border-radius:50%; display:grid; place-items:center;
  background:conic-gradient(var(--card) calc(var(--p) * 360deg), color-mix(in srgb, var(--c) 85%, var(--ink) 15%) 0); transition:background .9s linear; }
.ring-in { width:84px; height:84px; border-radius:50%; background:var(--card); display:flex; flex-direction:column; align-items:center; justify-content:center; }
.ring-time { font-weight:900; font-size:22px; font-variant-numeric:tabular-nums; }
.ring-lbl { font-size:11px; font-weight:800; color:var(--mute); }
.fb-main { flex:1; min-width:0; }
.fb-k { font-size:11.5px; font-weight:900; text-transform:uppercase; letter-spacing:.5px; color:var(--mute); }
.fb-name { font-weight:900; font-size:17px; margin:2px 0 6px; }
.fb-btns { display:flex; gap:6px; flex-wrap:wrap; }
.fb-btns .btn { padding:7px 12px; font-size:13px; }
.tsteps { display:flex; flex-direction:column; gap:3px; margin-bottom:8px; }
.tsteps.dim { opacity:.6; }
.tsteps.dim .step { font-size:13px; padding:2px 0; }
.curstep { background:var(--card); border-radius:16px; padding:9px 11px; margin-bottom:8px; display:flex; flex-direction:column; gap:3px; align-items:flex-start; }
.cs-k { font-size:11px; font-weight:900; text-transform:uppercase; letter-spacing:.5px; color:var(--mute); }
.cs-n { font-weight:900; font-size:16px; line-height:1.25; }
.cs-n small { color:var(--mute); font-weight:800; font-size:12.5px; }
.curstep .btn { margin-top:5px; padding:7px 14px; font-size:13px; }
.cs-all { font-weight:900; font-size:14px; margin-bottom:8px; }

/* étapes */
.step { display:flex; align-items:center; gap:8px; text-align:left; font-weight:700; font-size:14px; padding:4px 0; flex:1; }
.step.ok { color:var(--mute); text-decoration:line-through; }
.sbox { width:20px; height:20px; border-radius:7px; border:2px solid var(--mute); display:grid; place-items:center; font-size:12px; font-weight:900; flex:0 0 auto; }
.step.ok .sbox { background:var(--ok); border-color:var(--ok); color:#fff; }
.subrow { display:flex; align-items:center; gap:6px; }
.x { flex:0 0 auto; width:32px; height:32px; border-radius:50%; color:var(--mute); font-size:18px; }
.x[disabled] { opacity:.25; cursor:default; }
.x.play { font-size:13px; background:var(--accent-soft); color:var(--ink); }
.fsteps { display:flex; flex-direction:column; gap:6px; }
.frow { display:flex; align-items:center; gap:4px; }
.field.sm { padding:8px 10px; min-width:0; }
.minin.sm { padding:6px 8px; flex:0 0 auto; }
.minin.sm input { width:38px; }
.fnote { font-size:12.5px; font-weight:700; color:var(--mute); margin-top:6px; }
.chips.wd { margin-top:6px; }
.subadd { display:flex; gap:6px; margin-top:6px; }
.sub-input, .field { flex:1; width:100%; box-sizing:border-box; border:2px solid var(--line); background:var(--bg); border-radius:14px; padding:10px 12px; font:inherit; font-weight:700; color:var(--ink); outline:none; }
.sub-input:focus, .field:focus { border-color:var(--accent); }
textarea.field { resize:vertical; }

/* fiche du bas */
.scrim { position:fixed; inset:0; background:rgba(29,26,37,.35); z-index:60; animation:fade .2s; }
.sheet { position:fixed; left:0; right:0; bottom:0; margin:0 auto; max-width:560px; max-height:86vh; overflow-y:auto; z-index:61; background:var(--card);
  border-radius:28px 28px 0 0; padding:8px 18px calc(22px + env(safe-area-inset-bottom)); box-shadow:0 -10px 40px rgba(0,0,0,.2); animation:up .25s cubic-bezier(.2,.9,.3,1.2); box-sizing:border-box; }
.grab { width:44px; height:5px; border-radius:9px; background:var(--line); margin:4px auto 12px; }
.sh-title { font-weight:900; font-size:21px; margin-bottom:8px; }
.sh-meta { display:flex; flex-wrap:wrap; gap:6px; }
.pill { padding:4px 10px; border-radius:999px; background:color-mix(in srgb, var(--c, #ddd) 40%, var(--card)); font-weight:800; font-size:12.5px; }
.notes { margin-top:10px; background:var(--soft); border-radius:14px; padding:10px 12px; font-weight:600; white-space:pre-wrap; font-size:14px; }
.suggest { background:var(--accent-soft); border-radius:14px; padding:8px 12px; font-weight:800; font-size:13.5px; margin-bottom:10px; }
.sh-actions { display:flex; gap:8px; margin-top:18px; flex-wrap:wrap; }
.toast { position:fixed; left:50%; bottom:28px; transform:translate(-50%, 30px); opacity:0; background:var(--ink); color:var(--card); padding:11px 18px; border-radius:999px;
  font-weight:800; font-size:14px; z-index:80; transition:all .25s; pointer-events:none; max-width:86vw; text-align:center; }
.toast.show { opacity:1; transform:translate(-50%, 0); }
.err, .loading { margin:12px 18px; padding:14px; border-radius:16px; background:var(--soft); font-weight:700; }
@keyframes up { from { transform:translateY(40px); opacity:0; } }
@keyframes fade { from { opacity:0; } }
@media (prefers-reduced-motion: reduce) { * { animation:none !important; transition:none !important; } }
`;

if (!customElements.get('day-day-day-card')) customElements.define('day-day-day-card', DayDayDayCard);
window.customCards = window.customCards || [];
if (!window.customCards.find((c) => c.type === 'day-day-day-card')) {
  window.customCards.push({ type: 'day-day-day-card', name: 'Day day day', description: 'Planifier ses journées en douceur : réserve de tâches, jours en cartes, minuteur.', preview: false });
}
console.info(`%c DAY DAY DAY %c v${JD_VERSION} `, 'background:#7C6BD6;color:#fff;border-radius:4px 0 0 4px;padding:2px 6px', 'background:#ECE8FB;color:#2F2A3D;border-radius:0 4px 4px 0;padding:2px 6px');

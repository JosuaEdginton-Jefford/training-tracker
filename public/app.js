(() => {
  'use strict';
  const P = window.Plan;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString('en-GB', { maximumFractionDigits: 1 });
  const pts = n => (Math.round(n * 100) / 100).toLocaleString('en-GB', { maximumFractionDigits: 2 });
  const CORE = ['mobility', 'stretch', 'core', 'pushups', 'ut2', 'ut1', 'weights', 'weightsHeavy', 'weightsLight'];

  // ---- Store: this device keeps everything; the server is the shared copy for phone and laptop ----
  // Who is signed in, and their plan. Cached so the app opens offline.
  const ME = 'training-tracker.me', LEGACY = 'training-tracker.v1', DATE = /^\d{4}-\d{2}-\d{2}$/;
  let me = null;
  try { me = JSON.parse(localStorage.getItem(ME) || 'null'); } catch (e) { /* none yet */ }
  // The owner's plan switches to the home plan while there's no gym or erg
  function engine(m) {
    const e = P.engineFor(m && m.profile, m && m.plan), base = e.planOf;
    if (e.challenge) e.planOf = k => (P.homeOn(k, prefs().home) ? P.homePlanOf(k) : P.withCore(base(k)));
    return e;
  }
  let E = engine(me);
  const storeKey = email => (email ? LEGACY + ':' + email : LEGACY);
  const loadStore = key => { try { const s = JSON.parse(localStorage.getItem(key) || 'null'); if (s && s.days) return s; } catch (e) { /* empty */ } return { days: {}, lastPull: 0 }; };
  let LS = storeKey(me && me.email);
  let db = loadStore(LS);
  const dates = () => Object.keys(db.days).filter(k => DATE.test(k));
  const prefs = () => (db.days.prefs && db.days.prefs.data) || {};
  const swaps = () => prefs().swaps || {};
  const persist = () => { try { localStorage.setItem(LS, JSON.stringify(db)); } catch (e) { toast('Storage on this device is full'); } };
  const get = k => (db.days[k] && db.days[k].data) || null;
  function edit(k, fn) {
    const r = db.days[k] || (db.days[k] = { data: {}, updatedAt: 0 });
    fn(r.data);
    if (!r.data.code && DATE.test(k)) r.data.code = E.planOf(k).code;
    r.updatedAt = Math.max(Date.now(), r.updatedAt + 1);
    r.dirty = true;
    persist();
    queueSync();
  }

  // ---- Sync with the Cloudflare API ----
  const LABEL = { idle: 'Synced', saving: 'Saving…', local: 'Saved here', offline: 'Offline, saved here', signin: 'Sign in to sync', setup: 'Sync not set up', error: 'Sync failed, saved here' };
  let state = 'local', timer = 0, running = false, again = false;
  function show(s) { state = s; const b = $('#sync'); if (b) { b.textContent = LABEL[s]; b.dataset.s = s; } }
  function queueSync(ms = 800) { if (state === 'idle') show('saving'); clearTimeout(timer); timer = setTimeout(sync, ms); }
  async function call(path, opts = {}) {
    let r;
    try { r = await fetch('/api/' + path, { ...opts, headers: { 'content-type': 'application/json' }, redirect: 'manual', cache: 'no-store', credentials: 'same-origin' }); }
    catch (e) { throw { code: 'offline' }; }
    if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) throw { code: 'signin' };
    if (r.status === 503 || r.status === 404) throw { code: 'setup' };
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw { code: 'error' };
    return r.json();
  }
  async function sync() {
    if (running) { again = true; return; }
    running = true;
    let changed = false;
    try {
      for (const k of Object.keys(db.days)) {
        const r = db.days[k];
        if (!r.dirty) continue;
        const sent = r.updatedAt;
        const back = await call('days/' + k, { method: 'PUT', body: JSON.stringify({ data: r.data, updatedAt: sent }) });
        const cur = db.days[k];
        if (back.updatedAt > cur.updatedAt) { db.days[k] = { data: back.data, updatedAt: back.updatedAt }; changed = true; }
        else if (cur.updatedAt === sent) cur.dirty = false;
      }
      const res = await call('days?since=' + Math.max(0, (db.lastPull || 0) - 5000));
      for (const d of res.days || []) {
        const cur = db.days[d.date];
        if (!cur || (!cur.dirty && d.updatedAt > cur.updatedAt)) { db.days[d.date] = { data: d.data, updatedAt: d.updatedAt }; changed = true; }
        db.lastPull = Math.max(db.lastPull || 0, d.serverTs || 0);
      }
      persist();
      show('idle');
    } catch (e) {
      persist();
      show(e && LABEL[e.code] ? e.code : 'error');
    }
    running = false;
    if (changed) safeRender();
    if (again) { again = false; queueSync(300); }
  }

  // ---- Rendering ----
  const S = { custom: null, keep: false, tab: 'today', date: P.todayKey(), today: P.todayKey(), rows: {} };
  let pending = false;
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  function safeRender() { if (typing()) pending = true; else render(); }
  document.addEventListener('focusout', () => setTimeout(() => { if (pending && !typing()) { pending = false; render(); } }, 60));

  const card = (title, body, right = '') => `<section class="card">${title ? `<h2><span>${esc(title)}</span>${right}</h2>` : ''}${body}</section>`;
  const dateLine = k => P.fmt(k, { weekday: 'long', day: 'numeric', month: 'short' }) + (k === P.todayKey() ? ' · today' : '');
  // Tapping the date opens the phone's date picker, to jump back and fill in a missed day
  const dateSub = k => `<label class="when"><span class="sub">${esc(dateLine(k))} ▾</span><input type="date" data-f="jump" value="${k}" max="${P.addDays(P.todayKey(), 7)}" aria-label="Pick a date to view or fill in"></label>`;
  function head(inner, step = 1, what = 'day') {
    return `<header class="top"><button class="nav" data-act="move" data-n="${-step}" aria-label="Previous ${what}">‹</button><div>${inner}</div><button class="nav" data-act="move" data-n="${step}" aria-label="Next ${what}">›</button></header>` +
      (P.mondayOf(S.date) !== P.mondayOf(P.todayKey()) || (step === 1 && S.date !== P.todayKey()) ? '<button class="back" data-act="today">Back to today</button>' : '');
  }
  function history(name, gym, before) {
    return dates().filter(k => k < before && E.planOf(k).gym === gym).sort().reverse()
      .map(k => ({ key: k, sets: ((get(k) || {}).lifts || {})[name] || [] }))
      .filter(h => h.sets.some(s => s && +s.reps > 0));
  }
  const setRow = (name, i, s) => `<div class="set"><span class="n">${i + 1}</span>` +
    `<input inputmode="decimal" data-f="kg" data-name="${esc(name)}" data-i="${i}" value="${esc(s.kg || '')}" placeholder="kg" aria-label="${esc(name)} set ${i + 1} weight">` +
    `<span class="x">×</span><input inputmode="numeric" data-f="reps" data-name="${esc(name)}" data-i="${i}" value="${esc(s.reps || '')}" placeholder="reps" aria-label="${esc(name)} set ${i + 1} reps">` +
    `<button class="del" data-act="delset" data-name="${esc(name)}" data-i="${i}" aria-label="Clear ${esc(name)} set ${i + 1}">✕</button></div>`;
  const shownRows = (k, L, sets) => Math.max(L.sets, sets.length, S.rows[k + '|' + L.n] || 0);

  function addedFor(k, p, d, resolved) {
    const seen = new Set(resolved.map(L => L.n.toLowerCase())), out = [];
    const push = a => { const n = String(a.n || '').trim(); if (n && !seen.has(n.toLowerCase())) { seen.add(n.toLowerCase()); out.push({ ...a, n }); } };
    (((prefs().adds || {})[p.code]) || []).filter(a => !a.from || k >= a.from).forEach(a => push({ ...a, rec: true }));
    (d.added || []).forEach(push);
    Object.keys(d.lifts || {}).forEach(n => push({ n, kind: 'lift' }));
    Object.keys(d.cardioLog || {}).forEach(n => push({ n, kind: 'cardio' }));
    return out;
  }
  const anyHistory = (name, before) => dates().filter(k => k < before).sort().reverse()
    .map(k => ({ key: k, sets: ((get(k) || {}).lifts || {})[name] || [] })).filter(h => h.sets.some(s => s && +s.reps > 0));
  const addedTag = a => `<button class="del" data-act="unadd" data-n="${esc(a.n)}" data-rec="${a.rec ? 1 : ''}" aria-label="Remove ${esc(a.n)}">✕</button>`;
  function addedLiftCard(a, d, k, p) {
    const L = { n: a.n, r: a.r || '8-12', inc: P.incOf(a.n), sets: +a.sets || 3 };
    L.eff = E.effortFor(L, p.wk);
    const sets = (d.lifts || {})[a.n] || [], sg = P.suggest(L, p.wk, anyHistory(a.n, k));
    return `<section class="card"><div class="row"><h3>${esc(a.n)}</h3><span class="tgt">${a.rec ? 'every ' + esc(p.title) : 'added'}</span>${addedTag(a)}</div>` +
      `<p class="eff">${esc(L.eff.aim)}</p><p class="hint">${sg.last ? 'Last time (' + esc(sg.when) + '): ' + esc(sg.last) + '<br>' : ''}<b>${sg.last ? 'Aim' : 'First time'}: ${esc(sg.aim)}</b></p>` +
      Array.from({ length: shownRows(k, L, sets) }, (_, i) => setRow(a.n, i, sets[i] || {})).join('') +
      `<button class="add" data-act="addset" data-name="${esc(a.n)}">+ Set</button></section>`;
  }
  function cardioCard(a, d) {
    const v = (d.cardioLog || {})[a.n] || {}, fields = /erg|row/i.test(a.n) ? [['minutes', 'Minutes', 'decimal'], ['km', 'Distance, km', 'decimal'], ['rate', 'Rate', 'numeric']] : [['minutes', 'Minutes', 'decimal'], ['km', 'Distance, km', 'decimal']];
    return `<section class="card"><div class="row"><h3>${esc(a.n)}</h3><span class="tgt">${a.rec ? 'every session' : 'added'}</span>${addedTag(a)}</div>` +
      `<div class="set erg">${fields.map(([f, ph, mode]) => `<input inputmode="${mode}" data-cardio="${esc(a.n)}" data-f="${f}" value="${esc(v[f] || '')}" placeholder="${ph}" aria-label="${esc(a.n)} ${ph}">`).join('')}</div></section>`;
  }
  function addPicker(p) {
    const groups = Object.keys(P.ALTS).map(g => `<optgroup label="${esc(P.GROUP_NAMES[g] || g)}">${P.ALTS[g].map(([n]) => `<option value="lift:${esc(n)}">${esc(n)}</option>`).join('')}</optgroup>`).join('');
    const cardio = P.CARDIO.map(n => `<option value="cardio:${esc(n)}">${esc(n)}</option>`).join('');
    const keep = p.items.length ? `<label class="toggle"><input type="checkbox" data-f="addkeep"${S.keep ? ' checked' : ''}> Add it to every ${esc(p.title)} from now on</label>` : '';
    const custom = S.custom ? `<div class="exrow single"><input data-f="customname" maxlength="60" placeholder="${S.custom === 'cardio' ? 'Session name, e.g. Spin class' : 'Exercise name'}" aria-label="Name of the extra ${S.custom === 'cardio' ? 'session' : 'exercise'}"><button class="add" data-act="addcustom">Add</button></div>` : '';
    return card('Add something extra', `<select data-f="addpick" aria-label="Add an exercise or session"><option value="">+ Add an exercise or session</option><optgroup label="Cardio and classes">${cardio}<option value="custom:cardio">Something else…</option></optgroup>${groups}<optgroup label="Not on the list"><option value="custom:lift">Another exercise…</option></optgroup></select>${custom}${keep}`);
  }
  function addExtra(k, p, a) {
    if (S.keep && p.items.length) edit('prefs', d => { d.adds = d.adds || {}; const list = d.adds[p.code] = d.adds[p.code] || []; if (!list.some(x => x.n.toLowerCase() === a.n.toLowerCase())) list.push({ ...a, from: k }); });
    else edit(k, d => { const list = d.added = d.added || []; if (!list.some(x => x.n.toLowerCase() === a.n.toLowerCase())) list.push(a); });
    toast(S.keep && p.items.length ? 'Added to every ' + p.title + ' from today' : 'Added to this day');
    S.custom = null; render();
  }

  function viewToday() {
    const k = S.date, p = E.planOf(k), d = get(k) || {};
    let h = head(`${dateSub(k)}<h1>${esc(p.title)}</h1><div class="sub">${p.week ? 'Week ' + p.week + ' · ' + esc(p.phase) : ''}${p.note ? ' · ' + esc(p.note) : ''}</div>`);
    const ticks = p.items.map(it => {
      const on = P.done(it.id, d, p), auto = P.autoDone(it.id, d, p);
      return `<button class="tick${on ? ' on' : ''}" data-act="tick" data-id="${it.id}"${auto ? ' data-auto="1"' : ''} aria-pressed="${on}"><span class="box">${on ? '✓' : ''}</span><span class="nm">${esc(it.name)}</span><span class="dt">${esc(it.detail)}</span></button>`;
    }).join('');
    h += card('Checklist', ticks || `<p class="muted">${p.rest ? 'Rest day: log nothing and eat well.' : 'Nothing planned. Add anything you did under Other activity.'}</p>`, E.challenge ? `<span class="pts" id="daypts">${pts(P.linePts(P.dayLines(d, p)))} pts</span>` : '');

    // How to do the stretch and mobility, folded away until tapped
    if (E.challenge) for (const id of ['stretch', 'mobility']) {
      if (!p.items.some(it => it.id === id) || (id === 'mobility' && !p.home)) continue;
      const r = P.ROUTINES[id];
      h += `<details class="card routine"><summary>${esc(r.title)}</summary><p class="hint">${esc(r.how)}</p><ol>${r.moves.map(m => `<li>${esc(m)}</li>`).join('')}</ol></details>`;
    }
    const lifts = d.lifts || {};
    const resolved = P.resolveLifts(p, d, swaps(), M => E.effortFor(M, p.wk));
    const liftCard = L => {
      const sets = lifts[L.n] || [], sg = P.suggest(L, p.wk, p.home || L.core ? anyHistory(L.n, k) : history(L.n, p.gym, k)), alts = p.home && !L.core ? [] : P.altsFor({ n: L.base, g: L.g });
      const swap = alts.length > 1 ? `<select class="swap" data-f="swap" data-slot="${esc(L.slot)}" data-base="${esc(L.base)}" data-cur="${esc(L.n)}" aria-label="Swap ${esc(L.n)} for a similar exercise">${alts.map(a => `<option${a === L.n ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select>` : '';
      return `<section class="card"><div class="row"><h3>${esc(L.n)}</h3><span class="tgt">${esc(L.target)}</span></div>${swap}` +
        `<p class="eff">${esc(L.eff.aim)}${L.eff.why ? `<span> · ${esc(L.eff.why)}</span>` : ''}</p>` +
        `<p class="hint">${L.note ? esc(L.note) + '<br>' : ''}${sg.last ? 'Last time (' + esc(sg.when) + '): ' + esc(sg.last) + '<br>' : ''}<b>${sg.last ? 'Aim' : 'First time'}: ${esc(sg.aim)}</b></p>` +
        Array.from({ length: shownRows(k, L, sets) }, (_, i) => setRow(L.n, i, sets[i] || {})).join('') +
        `<button class="add" data-act="addset" data-name="${esc(L.n)}">+ Set</button></section>`;
    };
    h += resolved.filter(L => !L.core).map(liftCard).join('');
    const erg = d.erg || [];
    const FIELD = { split: ['Split, e.g. 2:25.0', 'text'], rate: ['Rate', 'numeric'], minutes: ['Minutes', 'decimal'], km: ['Distance, km', 'decimal'], metres: ['Metres', 'numeric'], rounds: ['Rounds done', 'numeric'] };
    p.erg.forEach((e, i) => {
      const v = erg[i] || {}, fields = e.fields || ['split', 'rate'];
      h += `<section class="card"><h3>${esc(e.label)}</h3><p class="hint">${esc(e.target)}${e.note ? '<br>' + esc(e.note) : ''}</p>${e.eff ? `<p class="eff">${esc(e.eff.aim)}${e.eff.why ? `<span> · ${esc(e.eff.why)}</span>` : ''}</p>` : ''}` +
        `<div class="set erg">${fields.map(f => { const [ph, mode] = FIELD[f] || [f, 'text']; return `<input inputmode="${mode}" data-f="${esc(f)}" data-erg="${i}" value="${esc(v[f] || '')}" placeholder="${esc(ph)}" autocomplete="off" aria-label="${esc(e.label)} ${esc(ph)}">`; }).join('')}</div></section>`;
    });

    h += resolved.filter(L => L.core).map(liftCard).join('');
    // Extras: your standing additions for this session, today's one-offs, and anything else logged on this day
    for (const a of addedFor(k, p, d, resolved)) h += a.kind === 'cardio' ? cardioCard(a, d) : addedLiftCard(a, d, k, p);
    h += addPicker(p);

    if (E.challenge) {
    const ex = (d.extras || []).map((x, i) => {
      const def = P.POINTS[x.type] || ['Unknown', 0];
      return def[2]
        ? `<div class="exrow"><span class="nm">${esc(def[0])}</span><input inputmode="decimal" data-ex="${i}" value="${esc(x.count)}" placeholder="0" aria-label="${esc(def[0])} amount"><span class="unit">${esc(def[2])}</span><button class="del" data-act="delex" data-i="${i}" aria-label="Remove ${esc(def[0])}">✕</button></div>`
        : `<div class="exrow single"><span class="nm">${esc(def[0])}, ${def[1]} pts</span><button class="del" data-act="delex" data-i="${i}" aria-label="Remove ${esc(def[0])}">✕</button></div>`;
    }).join('');
    const opts = Object.entries(P.POINTS).filter(([t]) => !CORE.includes(t))
      .map(([t, v]) => `<option value="${t}">${esc(v[0])}, ${v[1]} pts${v[2] ? ' per ' + esc(v[2].replace('x ', '')) : ''}</option>`).join('');
    const gymAs = p.gym ? `<label class="fld"><span>Gym counts as</span><select data-f="weightsType" aria-label="How the gym session is scored">${['weights', 'weightsHeavy', 'weightsLight'].map(t => `<option value="${t}"${(d.weightsType || (p.light ? 'weightsLight' : 'weights')) === t ? ' selected' : ''}>${esc(P.POINTS[t][0])}, ${P.POINTS[t][1]}</option>`).join('')}</select></label>` : '';
    h += card('Other activity', gymAs + ex + `<select data-f="addex" aria-label="Add an activity"><option value="">+ Add an activity</option>${opts}</select>`);
    }

    const ft = E.foodTarget(k, get), f = d.food || {};
    const kcalBit = ft.target ? `<b>${num(+f.kcal || 0)}</b> of ${esc(kcalText(ft))}` : `<b>${num(+f.kcal || 0)}</b> kcal`;
    const protBit = E.protein ? ` · <b>${num(+f.protein || 0)}</b> of ${esc(protText())}` : '';
    h += `<button class="card foodlink" data-act="tab" data-tab="food"><span>Food</span><span>${kcalBit}${protBit}</span></button>`;
    if (E.challenge && k >= P.HOME_FROM) {
      const back = P.backDate(prefs().home);
      h += card('Home plan', back
        ? `<p class="hint">Your gym and erg plan returns on ${esc(P.fmt(back, { weekday: 'long', day: 'numeric', month: 'short' }))}.</p><button class="btn ghost" data-act="homeoff">Clear the date and stay on the home plan</button>`
        : `<p class="hint">On until you're back in Durham. Pick the date you're back, then tap Set date.</p><label class="fld"><span>Back on</span><input type="date" id="homeback" min="${P.todayKey()}" aria-label="Date you are back in Durham"></label><button class="btn ghost" data-act="homeset">Set date</button>`);
    }
    h += card('Notes', `<textarea data-f="notes" placeholder="How it felt, niggles, swaps" aria-label="Notes">${esc(d.notes || '')}</textarea>`);
    return h;
  }

  const kcalText = ft => (ft.range ? num(ft.min) + '-' + num(ft.max) + ' kcal' : ft.target ? num(ft.target) + ' kcal' : '');
  const protText = () => (E.proteinRange ? E.proteinRange.join('-') + ' g protein' : E.protein ? num(E.protein) + ' g protein' : '');
  const foodLine = (ft, f) => { const e = +f.kcal || 0; if (!e) return 'Nothing logged yet'; if (ft.range) return e < ft.min ? num(ft.min - e) + ' kcal to reach ' + num(ft.min) : e <= ft.max ? 'In range, ' + num(ft.max - e) + ' kcal under the cap' : num(e - ft.max) + ' kcal over the ' + num(ft.max) + ' cap'; if (!ft.target) return num(e) + ' kcal logged'; const left = ft.target - e; return left > 0 ? num(left) + ' kcal to go' : 'Target hit' + (left < 0 ? ', ' + num(-left) + ' over' : ''); };
  function foodHint(ft, f) {
    const bits = [];
    if (ft.fixed) bits.push('Counts as exactly 3,800, whatever you eat.');
    else if (ft.owed > 0) bits.push('Includes ' + num(ft.owed) + ' kcal carried over from earlier this week' + (ft.capped === 'high' ? ', capped at 4,600.' : '.'));
    else if (ft.owed < 0) bits.push(num(-ft.owed) + ' kcal surplus taken off' + (ft.capped === 'low' ? ', with a floor of 3,000.' : '.'));
    const p = +f.protein || 0;
    if (E.proteinRange) bits.push(p < E.proteinRange[0] ? num(E.proteinRange[0] - p) + ' g protein to go.' : p <= E.proteinRange[1] ? 'Protein in range.' : 'Protein done.');
    else if (E.protein) bits.push(p >= E.protein ? 'Protein done.' : num(E.protein - p) + ' g protein to go.');
    return bits.join(' ');
  }
  function weekOwed(mon) {
    let owed = 0;
    for (let i = 0; i < 7; i++) { const kk = P.addDays(mon, i); if (E.foodTarget(kk, get).fixed) continue; const e = +(((get(kk) || {}).food || {}).kcal) || 0; if (e > 0) owed += E.kcal - e; }
    return owed > 0 ? num(owed) + ' kcal behind for the week so far.' : owed < 0 ? num(-owed) + ' kcal ahead for the week so far.' : 'On target for the week so far.';
  }
  function viewFood() {
    const k = S.date, f = (get(k) || {}).food || {}, ft = E.foodTarget(k, get);
    let h = head(`${dateSub(k)}<h1>Food</h1><div class="sub" id="foodtarget">${[kcalText(ft), protText()].filter(Boolean).join(' · ') || 'Log what you ate'}</div>`);
    const field = (n, label, unit) => `<label class="fld"><span>${label}</span><input inputmode="numeric" data-food="${n}" value="${esc(f[n] || '')}" placeholder="${unit}" aria-label="${label} for ${esc(P.fmt(k, { weekday: 'long' }))}"></label>`;
    h += card('Logged', field('kcal', 'Calories', 'kcal') + field('protein', 'Protein', 'g') + field('carbs', 'Carbs', 'g') + field('fat', 'Fat', 'g') +
      `<p class="big" id="foodbig">${esc(foodLine(ft, f))}</p><p class="hint" id="foodhint">${esc(foodHint(ft, f))}</p>`);
    const mon = P.mondayOf(k);
    let rows = '';
    for (let i = 0; i < 7; i++) {
      const kk = P.addDays(mon, i), ff = (get(kk) || {}).food || {}, t = E.foodTarget(kk, get), cur = kk === k;
      rows += `<tr data-act="pick" data-d="${kk}"${cur ? ' class="cur"' : ''}><td>${esc(P.fmt(kk, { weekday: 'short', day: 'numeric' }))}</td><td>${t.range ? num(t.min) + '-' + num(t.max) : t.target ? num(t.target) : '–'}</td>` +
        `<td${cur ? ' id="fk"' : ''}>${ff.kcal ? num(ff.kcal) : '–'}</td><td${cur ? ' id="fp"' : ''}>${ff.protein ? num(ff.protein) + ' g' : '–'}</td></tr>`;
    }
    h += card('This week', `<table class="tbl"><thead><tr><th>Day</th><th>Target</th><th>Eaten</th><th>Protein</th></tr></thead><tbody>${rows}</tbody></table>` +
      (E.rollover && E.kcal ? `<p class="hint" id="foodweek">${esc(weekOwed(mon))}</p>` : '') +
      (E.challenge ? `<p class="hint">Misses and surpluses roll into the next day, between 3,000 and 4,600. Days you don't log count as on target. Christmas Day and Boxing Day count as 3,800. The balance resets every Monday.</p>`
        : E.rollover && E.kcal ? `<p class="hint">Misses and surpluses roll into the next day within the week. Days you don't log count as on target. The balance resets every Monday.</p>` : ''));
    return h;
  }

  function viewWeekPlain() {
    const mon = P.mondayOf(S.date), keys = Array.from({ length: 7 }, (_, i) => P.addDays(mon, i));
    const rows = keys.map(k => ({ k, p: E.planOf(k), d: get(k) || {} }));
    const isDone = r => r.p.items.some(it => (it.main || it.id === 'weights' || it.id === 'cardio') && P.done(it.id, r.d, r.p));
    const planned = rows.filter(r => r.p.session).length, done = rows.filter(r => r.p.session && isDone(r)).length;
    let h = head(`<div class="sub">${esc(P.fmt(mon, { day: 'numeric', month: 'short' }))} to ${esc(P.fmt(keys[6], { day: 'numeric', month: 'short' }))}</div><h1>This week</h1><div class="sub">${esc(E.planOf(mon).phase || '')}</div>`, 7, 'week');
    h += card('Sessions', `<p class="big">${done} of ${planned} done</p>`);
    h += card('Days', rows.map(r => `<button class="dayrow" data-act="go" data-d="${r.k}"><span>${esc(P.fmt(r.k, { weekday: 'short', day: 'numeric' }))} · ${esc(r.p.title)}</span><span class="pts">${r.p.session && isDone(r) ? '✓ done' : ''}</span></button>`).join(''));
    return h;
  }
  function viewWeek() {
    if (!E.challenge) return viewWeekPlain();
    const mon = P.mondayOf(S.date), keys = Array.from({ length: 7 }, (_, i) => P.addDays(mon, i)), p0 = E.planOf(mon);
    const W = P.weekSummary(keys, get, P.todayKey(), E.planOf), rep = !!(get(mon) || {}).weekRep;
    const total = W.raw * W.mult * (rep ? 1.1 : 1) + W.rest;
    let h = head(`<div class="sub">${esc(P.fmt(mon, { day: 'numeric', month: 'short' }))} to ${esc(P.fmt(keys[6], { day: 'numeric', month: 'short' }))}</div><h1>${p0.week ? 'Week ' + p0.week : 'Before the plan'}</h1><div class="sub">${esc(p0.phase)}</div>`, 7, 'week');
    const LBL = { ut1: 'UT1', ut2: 'UT2', stretch: 'Stretching', core: 'Core', weights: 'Weights' };
    const need = Object.entries(W.need).map(([g, n]) => { const ok = W.count[g] >= n; return `<span>${LBL[g]}</span><span class="${ok ? 'ok' : 'no'}">${W.count[g]} of ${n}${ok ? ' ✓' : ''}</span>`; }).join('');
    const restLine = W.rest ? 'Rest day bonus banked.' : W.raw >= 10 ? 'Take a full day off to add the 2-point rest bonus.' : 'The rest day bonus needs 10 points first: ' + pts(10 - W.raw) + ' to go.';
    h += card('Points', `<p class="big">${pts(total)} pts</p><p class="hint">${pts(W.raw)} banked × ${W.mult} (${esc(W.tier)})${rep ? ' × 1.1 repetition' : ''}${W.rest ? ' + 2 rest day' : ''}</p>` +
      `<p class="hint">For the x1.5 this week:</p><div class="need">${need}</div><p class="hint">${esc(restLine)}</p>` +
      `<label class="toggle"><input type="checkbox" data-f="weekRep"${rep ? ' checked' : ''}> Same routine as last week (x1.1, if the organiser agrees)</label>`);
    h += card('Days', W.days.map(x => { const q = E.planOf(x.key); return `<button class="dayrow" data-act="go" data-d="${x.key}"><span>${esc(P.fmt(x.key, { weekday: 'short', day: 'numeric' }))} · ${esc(q.title)}${q.note ? `<span class="s">${esc(q.note)}</span>` : ''}</span><span class="pts">${pts(x.pts)}</span></button>`; }).join(''));
    return h;
  }

  const has = d => !!d && !!(Object.keys(d.lifts || {}).length || Object.keys(d.cardioLog || {}).length || (d.erg || []).some(e => e && Object.values(e).some(v => String(v).trim())) || (d.ticks || []).length || (d.extras || []).length || (d.food && (d.food.kcal || d.food.protein)) || d.notes);
  function summary(d) {
    const sets = Object.values(d.lifts || {}).reduce((s, a) => s + (a || []).filter(x => x && (x.kg || x.reps)).length, 0);
    const erg = (d.erg || []).filter(e => e && (e.split || e.minutes || e.km)).map(e => e.split || (e.km ? e.km + ' km' : e.minutes + ' min')), bits = [];
    if (sets) bits.push(sets + ' sets');
    if (erg.length) bits.push('erg ' + erg.join(', '));
    const extra = Object.keys(d.cardioLog || {}); if (extra.length) bits.push(extra.join(', '));
    if (d.food && d.food.kcal) bits.push(num(d.food.kcal) + ' kcal');
    return bits.join(' · ') || 'Ticks only';
  }
  const SYNC_HINT = {
    idle: 'Synced. Open the same address on your laptop to see everything.', saving: 'Saving…', local: 'Saved on this device.',
    offline: 'Offline. Everything is saved on this device and syncs when you are back online.',
    signin: 'Your Cloudflare sign-in has run out. Tap Sync now to sign in again.',
    setup: 'Sync is not set up yet, so your data stays on this device. The README has the setup steps.',
    error: 'The last sync failed. Everything is still saved on this device.',
  };
  const VERSION = 'v12'; // keep in step with the cache name in sw.js
  function viewHistory() {
    const keys = dates().filter(k => has(get(k))).sort().reverse();
    let h = `<header class="top"><span></span><div><h1>History</h1><div class="sub">${keys.length} day${keys.length === 1 ? '' : 's'} logged</div></div><span></span></header>`;
    h += card('Your data', `<button class="btn" data-act="csv" data-kind="sets">Download sets for Excel</button><button class="btn ghost" data-act="csv" data-kind="food">Download food for Excel</button>` +
      `<button class="btn ghost" data-act="import">Import the old set log's CSV</button><p class="hint" id="synchint">${esc(SYNC_HINT[state])}</p><button class="btn ghost" data-act="sync">Sync now</button><p class="hint">App version ${VERSION}${me ? ' · signed in as ' + esc(me.email) + ' · ' + (me.profile === 'main' ? (P.homeOn(P.todayKey(), prefs().home) ? 'home plan' : 'gym plan') : esc(me.profile) + ' plan') : ''}</p>`);
    h += card('Days', keys.length ? keys.map(k => { const d = get(k), q = E.planOf(k); return `<button class="dayrow" data-act="go" data-d="${k}"><span>${esc(P.fmt(k, { weekday: 'short', day: 'numeric', month: 'short' }))} · ${esc(q.title)}<span class="s">${esc(summary(d))}</span></span><span class="pts">${E.challenge ? pts(P.linePts(P.dayLines(d, q))) : ''}</span></button>`; }).join('') : '<p class="muted">Nothing logged yet.</p>');
    return h;
  }

  const VIEWS = { today: viewToday, food: viewFood, week: viewWeek, history: viewHistory };
  function render(top) {
    $('#main').innerHTML = VIEWS[S.tab]();
    document.querySelectorAll('.tabs button').forEach(b => { const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (top) window.scrollTo(0, 0);
  }
  // Light updates while typing, so the field you are in keeps its focus
  function refresh() {
    if (S.tab !== 'today') return;
    const k = S.date, p = E.planOf(k), d = get(k) || {}, el = $('#daypts');
    if (el) el.textContent = pts(P.linePts(P.dayLines(d, p))) + ' pts';
    document.querySelectorAll('.tick').forEach(b => {
      const on = P.done(b.dataset.id, d, p), auto = P.autoDone(b.dataset.id, d, p);
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.querySelector('.box').textContent = on ? '✓' : '';
      if (auto) b.dataset.auto = '1'; else delete b.dataset.auto;
    });
  }
  function refreshFood() {
    if (S.tab !== 'food') return;
    const k = S.date, f = (get(k) || {}).food || {}, ft = E.foodTarget(k, get), set = (id, v) => { const el = $('#' + id); if (el) el.textContent = v; };
    set('foodbig', foodLine(ft, f)); set('foodhint', foodHint(ft, f)); set('foodweek', weekOwed(P.mondayOf(k)));
    set('fk', f.kcal ? num(f.kcal) : '–'); set('fp', f.protein ? num(f.protein) + ' g' : '–');
  }

  // ---- CSV in and out ----
  const cell = v => { v = String(v ?? ''); if (/^[=+@]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  function csv(kind) {
    const out = kind === 'food' ? [['Date', 'Calories', 'Protein g', 'Carbs g', 'Fat g', 'Target']] : [['Date', 'Session', 'Exercise', 'Set', 'Kg', 'Reps', 'Split', 'Rate', 'Notes', 'Minutes', 'Km']];
    for (const k of dates().sort()) {
      const d = get(k) || {}, q = E.planOf(k);
      if (kind === 'food') { const f = d.food || {}; if (f.kcal || f.protein || f.carbs || f.fat) out.push([k, f.kcal || '', f.protein || '', f.carbs || '', f.fat || '', E.foodTarget(k, get).target]); continue; }
      const n0 = out.length, add = r => out.push([k, q.title, ...r, out.length === n0 ? d.notes || '' : '']);
      for (const [ex, sets] of Object.entries(d.lifts || {})) (sets || []).forEach((s, i) => { if (s && (s.kg || s.reps)) add([ex, i + 1, s.kg || '', s.reps || '', '', '']); });
      for (const [n, c] of Object.entries(d.cardioLog || {})) if (c && Object.values(c).some(v => String(v).trim())) { add([n, 1, '', '', '', c.rate || '']); out[out.length - 1].push(c.minutes || '', c.km || ''); }
      (d.erg || []).forEach((e, j) => { if (e && (e.split || e.rate || e.minutes || e.km)) { add([(q.erg[j] || {}).label || 'Piece ' + (j + 1), j + 1, '', '', e.split || '', e.rate || '']); out[out.length - 1].push(e.minutes || '', e.km || ''); } });
      if (out.length === n0 && d.notes) add(['', '', '', '', '', '']);
    }
    const blob = new Blob(['\ufeff' + out.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = (kind === 'food' ? 'food-log-' : 'set-log-') + P.todayKey() + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function parseCSV(t) {
    const rows = []; let row = [], cur = '', q = false;
    t = t.replace(/^\ufeff/, '');
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }
  function importCSV(text) {
    const rows = parseCSV(text), head = (rows.shift() || []).map(s => s.trim().toLowerCase()), col = n => head.indexOf(n);
    const iD = col('date'), iE = col('exercise'), iS = col('set'), iK = col('kg'), iR = col('reps'), iSp = col('split'), iRt = col('rate'), iN = col('notes');
    if (iD < 0 || iE < 0) { toast("That file isn't a set log CSV"); return; }
    const un = v => String(v || '').replace(/^'/, '').trim();
    const byDay = {};
    for (const r of rows) { const k = un(r[iD]); if (/^\d{4}-\d{2}-\d{2}$/.test(k)) (byDay[k] = byDay[k] || []).push(r); }
    let n = 0;
    for (const [k, list] of Object.entries(byDay)) {
      edit(k, d => {
        for (const r of list) {
          const ex = un(r[iE]), i = Math.max(1, parseInt(un(r[iS]), 10) || 1) - 1, split = iSp >= 0 ? un(r[iSp]) : '', rate = iRt >= 0 ? un(r[iRt]) : '', note = iN >= 0 ? un(r[iN]) : '';
          if (note && !(d.notes || '').includes(note)) d.notes = (d.notes ? d.notes + '\n' : '') + note;
          if (!ex) continue;
          if (split || rate || /piece/i.test(ex)) {
            const E = d.erg = d.erg || []; while (E.length <= i) E.push({});
            if (!E[i].split && !E[i].rate) { E[i] = { split, rate }; n++; }
            continue;
          }
          const L = d.lifts = d.lifts || {}, arr = L[ex] = L[ex] || []; while (arr.length <= i) arr.push({});
          if (!arr[i].kg && !arr[i].reps) { arr[i] = { kg: iK >= 0 ? un(r[iK]) : '', reps: iR >= 0 ? un(r[iR]) : '' }; n++; }
        }
      });
    }
    toast(n ? 'Imported ' + n + ' sets and erg pieces' : 'Nothing new to import');
    render();
  }

  // ---- Events ----
  let tt = 0;
  function toast(m) {
    let el = $('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = m; clearTimeout(tt); tt = setTimeout(() => el.remove(), 2400);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act, k = S.date;
    if (a === 'tab') { S.tab = b.dataset.tab; render(true); }
    else if (a === 'move') { S.date = P.addDays(S.date, +b.dataset.n); render(true); }
    else if (a === 'today') { S.date = P.todayKey(); render(true); }
    else if (a === 'go') { S.date = b.dataset.d; S.tab = 'today'; render(true); }
    else if (a === 'pick') { S.date = b.dataset.d; render(); }
    else if (a === 'tick') {
      if (b.dataset.auto) { toast('Ticked from what you logged'); return; }
      const id = b.dataset.id;
      edit(k, d => { const t = new Set(d.ticks || []); if (t.has(id)) t.delete(id); else t.add(id); d.ticks = [...t]; });
      refresh();
    }
    else if (a === 'addset') {
      const p = E.planOf(k), name = b.dataset.name, L = P.resolveLifts(p, get(k) || {}, swaps(), M => E.effortFor(M, p.wk)).find(x => x.n === name) || (() => { const a = addedFor(k, p, get(k) || {}, []).find(x => x.n === name); return a ? { n: name, sets: +a.sets || 3 } : null; })();
      if (!L) return;
      const n = shownRows(k, L, ((get(k) || {}).lifts || {})[name] || []);
      S.rows[k + '|' + name] = n + 1;
      render();
      const el = document.querySelector(`input[data-f="kg"][data-i="${n}"][data-name="${CSS.escape(name)}"]`);
      if (el) el.focus();
    }
    else if (a === 'delset') {
      const name = b.dataset.name, i = +b.dataset.i;
      edit(k, d => { const arr = (d.lifts || {})[name]; if (arr) { arr.splice(i, 1); if (!arr.some(s => s && (s.kg || s.reps))) delete d.lifts[name]; } });
      const key = k + '|' + name; if (S.rows[key]) S.rows[key]--;
      render();
    }
    else if (a === 'unadd') {
      const n = b.dataset.n, d0 = get(k) || {}, p = E.planOf(k);
      const logged = ((d0.lifts || {})[n] || []).some(x => x && (x.kg || x.reps)) || Object.values((d0.cardioLog || {})[n] || {}).some(v => String(v).trim());
      if (logged) { toast('Clear what you logged for ' + n + ' first'); return; }
      if (b.dataset.rec) edit('prefs', d => { d.adds = d.adds || {}; const list = d.adds[p.code] || []; d.adds[p.code] = list.filter(x => x.n.toLowerCase() !== n.toLowerCase()); });
      edit(k, d => { d.added = (d.added || []).filter(x => x.n.toLowerCase() !== n.toLowerCase()); if (d.lifts) delete d.lifts[n]; if (d.cardioLog) delete d.cardioLog[n]; });
      toast(b.dataset.rec ? 'Removed from every ' + p.title : 'Removed'); render();
    }
    else if (a === 'addcustom') {
      const el = $('input[data-f="customname"]'), n = el ? el.value.trim().slice(0, 60) : '';
      if (!n) { toast('Type a name first'); return; }
      addExtra(k, E.planOf(k), { n, kind: S.custom === 'cardio' ? 'cardio' : 'lift' });
    }
    else if (a === 'homeset') {
      const v = ($('#homeback') || {}).value || '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < P.todayKey()) { toast('Pick today or a later date first'); return; }
      edit('prefs', d => { d.home = { back: v }; }); render(); toast('Gym plan returns on ' + P.fmt(v, { weekday: 'short', day: 'numeric', month: 'short' }));
    }
    else if (a === 'homeoff') { edit('prefs', d => { d.home = { stay: true }; }); render(); toast('Home plan is on'); }
    else if (a === 'delex') { edit(k, d => { (d.extras || []).splice(+b.dataset.i, 1); }); render(); }
    else if (a === 'csv') csv(b.dataset.kind);
    else if (a === 'import') $('#importFile').click();
    else if (a === 'sync') { if (state === 'signin') location.reload(); else { sync(); if (S.tab === 'history') setTimeout(() => { const el = $('#synchint'); if (el) el.textContent = SYNC_HINT[state]; }, 1500); } }
  });
  document.addEventListener('input', e => {
    const t = e.target, k = S.date, v = t.value;
    if (t.dataset.f === 'kg' || t.dataset.f === 'reps') {
      const name = t.dataset.name, i = +t.dataset.i, f = t.dataset.f;
      edit(k, d => {
        const L = d.lifts = d.lifts || {}, arr = L[name] = L[name] || [];
        while (arr.length <= i) arr.push({});
        arr[i][f] = v.trim();
        while (arr.length && !arr[arr.length - 1].kg && !arr[arr.length - 1].reps) arr.pop();
        if (!arr.length) delete L[name];
      });
      refresh();
    } else if (t.dataset.erg != null) {
      const i = +t.dataset.erg;
      edit(k, d => { const E = d.erg = d.erg || []; while (E.length <= i) E.push({}); E[i][t.dataset.f] = v.trim(); });
      refresh();
    } else if (t.dataset.food) {
      edit(k, d => { (d.food = d.food || {})[t.dataset.food] = v.replace(/[^\d.]/g, ''); });
      refreshFood();
    } else if (t.dataset.cardio != null) {
      const n = t.dataset.cardio;
      edit(k, d => { const C = d.cardioLog = d.cardioLog || {}; (C[n] = C[n] || {})[t.dataset.f] = v.trim(); });
    } else if (t.dataset.ex != null) {
      edit(k, d => { const x = (d.extras || [])[+t.dataset.ex]; if (x) x.count = v.replace(/[^\d.]/g, ''); });
      refresh();
    } else if (t.dataset.f === 'notes') edit(k, d => { d.notes = v; });
  });
  document.addEventListener('change', e => {
    const t = e.target, k = S.date;
    if (t.dataset.f === 'addex' && t.value) { const type = t.value; edit(k, d => { (d.extras = d.extras || []).push({ type, count: P.POINTS[type][2] ? '' : 1 }); }); render(); }
    else if (t.dataset.f === 'addkeep') { S.keep = t.checked; }
    else if (t.dataset.f === 'addpick' && t.value) {
      const [kind, ...rest] = t.value.split(':'), n = rest.join(':');
      if (kind === 'custom') { S.custom = n; render(); const el = $('input[data-f="customname"]'); if (el) el.focus(); }
      else addExtra(k, E.planOf(k), { n, kind });
    }
    else if (t.dataset.f === 'swap') {
      const slot = t.dataset.slot, base = t.dataset.base, cur = t.dataset.cur, v = t.value;
      const loggedToday = (((get(k) || {}).lifts || {})[cur] || []).some(x => x && (x.kg || x.reps));
      edit('prefs', d => { d.swaps = d.swaps || {}; if (v === base) delete d.swaps[slot]; else d.swaps[slot] = v; });
      render();
      toast(loggedToday ? 'Swapped from your next session. Today keeps the sets you logged.' : 'Swapped to ' + v + ' from now on');
    }
    else if (t.dataset.f === 'weightsType') { edit(k, d => { d.weightsType = t.value; }); refresh(); }
    else if (t.dataset.f === 'weekRep') { edit(P.mondayOf(S.date), d => { d.weekRep = t.checked; }); render(); }
    else if (t.dataset.f === 'jump' && /^\d{4}-\d{2}-\d{2}$/.test(t.value)) { S.date = t.value; t.blur(); render(true); }
    else if (t.id === 'importFile' && t.files && t.files[0]) { t.files[0].text().then(importCSV); t.value = ''; }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = P.todayKey();
    if (S.today !== now) { S.today = now; S.date = now; S.tab = 'today'; safeRender(); } // a new day always opens on today
    loadMe();
    sync();
  });
  window.addEventListener('online', () => sync());
  setInterval(() => { if (document.visibilityState === 'visible' && state !== 'setup' && state !== 'signin') sync(); }, 60000);

  async function loadMe() {
    let info;
    try { info = await call('me'); } catch (e) { return; } // offline or not set up: keep what's cached
    let plan = null;
    if (info.profile && info.profile !== 'main') {
      try { const r = await fetch('/plans/' + info.profile + '.json', { cache: 'no-store', redirect: 'manual' }); if (r.ok) plan = await r.json(); } catch (e) { /* offline */ }
      if (!plan) plan = me && me.profile === info.profile && me.plan ? me.plan : null;
      if (!plan) return; // couldn't load it: keep what's showing and try again next time
    }
    const next = { email: info.email, profile: info.profile || 'main', plan };
    const changed = JSON.stringify(next) !== JSON.stringify(me);
    const target = storeKey(next.email);
    if (LS !== target) {
      // The first time on this device, your existing data moves into your own store
      if (!localStorage.getItem(target) && LS === LEGACY && next.profile === 'main') { LS = target; persist(); localStorage.removeItem(LEGACY); }
      else { LS = target; db = loadStore(LS); }
    }
    me = next;
    try { localStorage.setItem(ME, JSON.stringify(me)); } catch (e) { /* full */ }
    E = engine(me);
    if (me.plan && me.plan.name) { const b = $('.brand'); if (b) b.textContent = me.plan.name; }
    if (changed) safeRender();
  }

  show('local');
  if (me && me.plan && me.plan.name) $('.brand').textContent = me.plan.name;
  render();
  // One-off: the stretch done on 16 Dec was never ticked. Runs once, after the first sync has the day.
  function patchStretch() {
    if (!me || me.profile !== 'main' || !db.days['2026-12-16'] || state !== 'idle' || prefs().stretch16) return;
    edit('2026-12-16', d => { d.ticks = [...new Set([...(d.ticks || []), 'stretch'])]; });
    edit('prefs', d => { d.stretch16 = true; });
    safeRender();
  }
  loadMe().then(sync).then(patchStretch);
  // iPhones keep a Home Screen app in memory for days, so look for a new version each time it's opened, and load it.
  // Everything typed is already saved on the device, but wait until no field is in use.
  if ('serviceWorker' in navigator) {
    const hadOne = !!navigator.serviceWorker.controller;
    let fresh = false, reg = null;
    const reload = () => { if (fresh && !typing()) { fresh = false; location.reload(); } };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne) { fresh = true; reload(); } });
    document.addEventListener('focusout', () => setTimeout(reload, 400));
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(r => { reg = r; }).catch(() => {});
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { reload(); if (reg) reg.update().catch(() => {}); } });
  }
})();

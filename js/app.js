{
// ---------- state ----------
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'fairwaylab.v1';
const CLUBS = ['Dr', '3W', '5W', '7W', 'Hy', '3i', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW'];
const IMAGERY = {
  esri: { name: 'Esri World Imagery', url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max: 19, attr: 'Imagery © Esri, Maxar, Earthstar Geographics' },
  clarity: { name: 'Esri Clarity (often sharper)', url: 'https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', max: 19, attr: 'Imagery © Esri, Maxar' },
  usgs: { name: 'USGS (US only)', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', max: 16, attr: 'Imagery: USGS The National Map' }
};

let S = null;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (!S || S.v !== 1) S = { v: 1, courses: {}, rounds: [], settings: { imagery: 'esri', outlines: true, pattern: true }, active: null };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Could not save: browser storage is full. Export your data from the Rounds tab.'); } };

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const toParStr = d => d === 0 ? 'E' : (d > 0 ? '+' + d : String(d));

const R = () => S.rounds.find(r => r.id === S.active);
const C = (r = R()) => r && S.courses[r.courseId];
let view = 'home', curHole = 1, measure = null, measureOn = false, pickMode = null, setup = null, detailId = null;

// ---------- toast & modal ----------
let tt;
function toast(msg, ms = 3200) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms); }
function modal(html) { $('#modal .mbox').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { $('#modal').hidden = true; $('#modal .mbox').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
function ask(text, ok = 'OK', danger = false) {
  return new Promise(res => {
    modal(`<p>${esc(text)}</p><div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn ghost" id="mNo">Cancel</button><button class="btn ${danger ? 'dan' : 'pri'}" id="mYes">${esc(ok)}</button></div>`);
    $('#mNo').onclick = () => { closeModal(); res(false); };
    $('#mYes').onclick = () => { closeModal(); res(true); };
  });
}

// ---------- navigation ----------
function show(v) {
  view = v;
  document.body.classList.toggle('playing', v === 'play');
  if (v !== 'play') { stopGps(); releaseWake(); }
  $$('.view').forEach(e => e.hidden = e.id !== 'v-' + v);
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v || (v === 'round' && b.dataset.v === 'home')));
  if (v === 'home') renderHome();
  if (v === 'stats') renderStats();
  if (v === 'round') renderRound();
  if (v === 'play') enterPlay();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.v); });

// ---------- home ----------
const HERO_ART = `<svg class="art" viewBox="0 0 200 200"><ellipse cx="120" cy="120" rx="70" ry="48" fill="#3f8f4f"/><ellipse cx="128" cy="112" rx="30" ry="20" fill="#5fb36b"/><ellipse cx="70" cy="150" rx="22" ry="12" fill="#e8d7a6"/><path d="M128 112V58" stroke="#fff" stroke-width="3"/><path d="M128 58l26 9-26 9z" fill="#ffd23f"/><path d="M20 190 Q60 150 96 140 T128 112" stroke="#fff" stroke-width="2.5" stroke-dasharray="5 6" fill="none"/></svg>`;

function roundScore(r) {
  let strokes = 0, par = 0, done = 0, sg = 0, graded = 0;
  Object.values(r.holes).forEach(h => {
    if (!h.done || !h.pin) return;
    const a = SG.analyze(h); strokes += a.strokes; par += h.par; done++;
    a.seq.forEach(s => { if (s.sg != null) { sg += s.sg; graded++; } });
  });
  return { strokes, par, done, sg, graded };
}

function renderHome() {
  const act = R();
  const rounds = S.rounds.slice().sort((a, b) => (b.date + b.created).localeCompare(a.date + a.created));
  const item = r => {
    const sc = roundScore(r);
    return `<button class="ritem" data-round="${esc(r.id)}"><span class="sc num">${sc.done ? sc.strokes : '-'}</span><span><span class="t">${esc(r.courseName)}</span>${r.id === S.active && !r.finished ? ' <span class="badge">In progress</span>' : ''}<br><span class="s">${fmtDate(r.date)} · ${sc.done} holes${sc.done ? ' · ' + toParStr(sc.strokes - sc.par) : ''}</span></span><span class="num ${SG.cls(sc.sg)}" style="font-size:20px;font-weight:700">${sc.graded ? SG.fmt(sc.sg) : ''}</span></button>`;
  };
  $('#v-home').innerHTML = `<div class="wrap">
    <div class="hero">${HERO_ART}
      <h1>Fairway Lab</h1>
      <p>Tap where every shot finished on a satellite view of the hole. You get strokes gained after each shot, your miss patterns, and a practice plan built from your own rounds.</p>
      <div class="row">
        ${act && !act.finished ? `<button class="btn pri" id="resume">Resume round · hole ${act.lastHole || act.start}</button><button class="btn" id="newRound">New round</button>` : `<button class="btn pri" id="newRound">Start a round</button>`}
      </div>
    </div>
    <h2>Rounds</h2>
    ${rounds.length ? `<div class="rlist">${rounds.map(item).join('')}</div>` : `<div class="card empty">No rounds yet. Start one on the course, or enter a round you already played: the map works the same way afterwards.</div>`}
    <p class="note" style="margin-top:8px">Strokes gained is measured against an approximate PGA Tour baseline, so negative numbers are normal. Watch the trend and where the biggest losses come from.</p>
    <h2>Your data</h2>
    <div class="card">
      <p class="small mute">Everything is stored in this browser only. Export a backup now and then, and import it on another device.</p>
      <div class="row"><button class="btn sm" id="exp">Export backup</button><label class="btn sm" for="impf">Import backup</label><input type="file" id="impf" accept=".json,application/json" hidden></div>
      <h3>Saved courses</h3>
      ${Object.values(S.courses).length ? Object.values(S.courses).map(c => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding:6px 0"><span>${esc(c.name)} <span class="mute small">${c.holes.filter(h => h.line).length}/${c.holes.length} holes mapped</span></span><button class="btn sm ghost dan" data-delcourse="${esc(c.id)}">Remove</button></div>`).join('') : '<p class="mute small">None yet.</p>'}
    </div>
  </div>`;
}
$('#v-home').addEventListener('click', async e => {
  const t = e.target.closest('button,label'); if (!t) return;
  if (t.id === 'newRound') coursePicker();
  else if (t.id === 'resume') { curHole = R().lastHole || R().start; show('play'); }
  else if (t.dataset.round) { detailId = t.dataset.round; show('round'); }
  else if (t.id === 'exp') exportData();
  else if (t.dataset.delcourse) {
    const id = t.dataset.delcourse;
    if (S.rounds.some(r => r.courseId === id)) return toast('This course has rounds. Delete those rounds first.');
    if (await ask('Remove this saved course?', 'Remove', true)) { delete S.courses[id]; save(); renderHome(); }
  }
});
$('#v-home').addEventListener('change', e => { if (e.target.id === 'impf' && e.target.files[0]) importData(e.target.files[0]); });

function exportData() {
  const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `fairway-lab-backup-${today()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function importData(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const d = JSON.parse(fr.result);
      if (d.v !== 1 || !Array.isArray(d.rounds)) throw new Error('bad');
      Object.assign(S.courses, d.courses || {});
      const ids = new Set(S.rounds.map(r => r.id));
      let n = 0; d.rounds.forEach(r => { if (!ids.has(r.id)) { S.rounds.push(r); n++; } });
      save(); renderHome(); toast(`Imported ${n} round${n === 1 ? '' : 's'}.`);
    } catch (e) { toast('That file is not a Fairway Lab backup.'); }
  };
  fr.readAsText(file);
}

// ---------- course picker ----------
// Location with a 5-minute cache, so repeat lookups are instant.
function getPos(high = false) {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Location is not available in this browser'));
    navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: high, timeout: 12000, maximumAge: high ? 5000 : 300000 });
  });
}
async function geoGranted() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch (e) { return false; }
}

function coursePicker() {
  const saved = Object.values(S.courses).sort((a, b) => (b.lastPlayed || b.created) - (a.lastPlayed || a.created));
  modal(`<h2>Where are you playing?</h2>
    ${saved.length ? `<h3 style="margin-top:0">Your courses</h3><div class="res">${saved.slice(0, 5).map(c => `<button data-saved="${esc(c.id)}">${esc(c.name)}<small>${c.holes.filter(h => h.line).length} of ${c.holes.length} holes mapped · opens instantly</small></button>`).join('')}</div>` : ''}
    <div class="row" style="margin-top:8px"><button class="btn pri" id="sNear">Courses near me</button><button class="btn" id="sMap">Find it on the map</button></div>
    <form id="sForm" class="row" style="margin-top:8px"><input type="search" id="sQ" class="grow" placeholder="Or search: course name or town" aria-label="Course name or town" autocomplete="off"><button class="btn">Search</button></form>
    <div class="res" id="sRes"></div>
    <p class="note">Course maps come from OpenStreetMap. Holes that aren't mapped yet take two taps each the first time you play them, then they're saved.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="sClose">Close</button></div>`);
  const res = $('#sRes');
  let items = [];
  const list = (xs, more) => {
    items = xs;
    res.innerHTML = xs.length ? xs.map((x, i) => {
      const have = S.courses[`osm-${x.osmType}-${x.osmId}`];
      return `<button data-i="${i}">${esc(x.name)}<small>${x.dist != null ? (x.dist / 1609.34).toFixed(1) + ' mi away' : esc(x.sub || '')}${have ? ' · saved, opens instantly' : ''}</small></button>`;
    }).join('') + (more ? '<p class="mute small">Still looking for more...</p>' : '') : '<p class="mute">Nothing found. Try the town name, or find it on the map.</p>';
  };
  $('#sForm').onsubmit = async e => {
    e.preventDefault(); const q = $('#sQ').value.trim(); if (!q) return;
    res.innerHTML = '<p class="mute">Searching...</p>';
    try { list(await Course.search(q)); } catch (err) { res.innerHTML = `<p class="neg">Search failed (${esc(err.message)}). Check your connection.</p>`; }
  };
  const near = async () => {
    res.innerHTML = '<p class="mute">Finding your location...</p>';
    let p;
    try { p = await getPos(false); } catch (err) { res.innerHTML = `<p class="neg">Location blocked: ${esc(err.message)}. Search by name instead.</p>`; return; }
    res.innerHTML = '<p class="mute">Looking for courses nearby...</p>';
    let got = false;
    try {
      const final = await Course.nearby(p.coords.latitude, p.coords.longitude, xs => { got = true; list(xs, true); });
      list(final);
    } catch (err) { if (!got) res.innerHTML = `<p class="neg">Could not reach the course servers (${esc(err.message)}). Try search instead.</p>`; else list(items); }
  };
  $('#sNear').onclick = near;
  $('#sMap').onclick = () => { closeModal(); startPick(null); };
  $('#sClose').onclick = closeModal;
  res.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) chooseResult(items[+b.dataset.i]); };
  $$('[data-saved]').forEach(b => b.onclick = () => holesChooser(S.courses[b.dataset.saved]));
  // If location is already allowed, start the nearby search straight away.
  geoGranted().then(ok => { if (ok && $('#sRes') === res && !res.innerHTML) near(); });
}

async function chooseResult(x) {
  const have = S.courses[`osm-${x.osmType}-${x.osmId}`];
  if (have && have.mapped) return holesChooser(have);
  modal(`<h2>${esc(x.name)}</h2><p class="mute">Loading the course map from OpenStreetMap...</p>`);
  try {
    const c = await Course.load(x);
    if (!c.mapped && !x.golf) { closeModal(); startPick([x.lon, x.lat]); toast('No mapped holes there. Pan to the course and tap Load course here.', 5000); return; }
    const old = S.courses[c.id];
    if (old) { c.holes.forEach(h => { const o = old.holes.find(k => k.n === h.n); if (o && o.line && (o.manual || !h.line)) Object.assign(h, { line: o.line, par: o.par, manual: o.manual }); else if (o && o.parSet) { h.par = o.par; h.parSet = true; } }); }
    S.courses[c.id] = c; save();
    holesChooser(c);
  } catch (err) {
    modal(`<h2>Couldn't load the course</h2><p class="neg">${esc(err.message)}</p><p class="mute">The free course server is sometimes busy. Try again in a minute.</p><div class="row" style="justify-content:flex-end"><button class="btn" id="mBack">Back</button></div>`);
    $('#mBack').onclick = coursePicker;
  }
}

function holesChooser(c) {
  const mapped = c.holes.filter(h => h.line).length, n = c.holes.length;
  const counts = { green: c.feats.green.length, bunker: c.feats.bunker.length, water: c.feats.water.length };
  modal(`<h2>${esc(c.name)}</h2>
    <p>${mapped ? `<b>${mapped} of ${n}</b> holes mapped, with ${counts.green} greens, ${counts.bunker} bunkers and ${counts.water} water areas for automatic lies.` : `No holes are mapped here yet. You'll tap the tee and the green once per hole and it's saved for next time.`}</p>
    <h3>Holes</h3>
    <div class="seg" id="hSeg">${n >= 18 ? '<button class="on" data-h="1-18">18 holes</button><button data-h="1-9">Front 9</button><button data-h="10-18">Back 9</button>' : `<button class="on" data-h="1-${n}">${n} holes</button>`}</div>
    <h3>Date</h3>
    <input type="text" id="hDate" value="${today()}" aria-label="Round date (YYYY-MM-DD)" inputmode="numeric">
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" id="hBack">Back</button><button class="btn pri" id="hGo">Tee off</button></div>`);
  let range = $('#hSeg button.on').dataset.h;
  $('#hSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#hSeg button').forEach(x => x.classList.toggle('on', x === b)); range = b.dataset.h; };
  $('#hBack').onclick = coursePicker;
  $('#hGo').onclick = () => {
    const [a, b] = range.split('-').map(Number);
    const date = /^\d{4}-\d{2}-\d{2}$/.test($('#hDate').value) ? $('#hDate').value : today();
    const r = { id: 'r' + Date.now().toString(36), courseId: c.id, courseName: c.name, date, created: String(Date.now()), start: a, end: b, holes: {}, lastHole: a };
    S.rounds.push(r); S.active = r.id; c.lastPlayed = Date.now(); save();
    closeModal(); curHole = a; show('play');
  };
}

// ---------- map ----------
let map = null, mapReady = false, markers = [], shownCourse = null;
const F = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties });
const setData = (id, feats) => { const s = map && map.getSource(id); if (s) s.setData({ type: 'FeatureCollection', features: feats }); };

function styleFor(k) {
  const im = IMAGERY[k] || IMAGERY.esri;
  return { version: 8, sources: { sat: { type: 'raster', tiles: [im.url], tileSize: 256, maxzoom: im.max, attribution: im.attr } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#1d2b22' } }, { id: 'sat', type: 'raster', source: 'sat' }] };
}
function ensureMap() {
  if (map) return;
  if (!window.maplibregl) { $('#playempty').hidden = false; $('#playempty').innerHTML = '<div><h2>Map library did not load</h2><p class="mute">Check your internet connection and reload.</p></div>'; return; }
  map = new maplibregl.Map({ container: 'map', style: styleFor(S.settings.imagery), center: [-98, 39], zoom: 3, maxZoom: 21, attributionControl: { compact: true }, pitchWithRotate: false, touchPitch: false });
  map.touchZoomRotate.enableRotation();
  map.on('load', () => {
    const add = (id) => map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    ['feats', 'hole', 'pattern', 'arcs', 'shots', 'topin', 'ghostline', 'measure'].forEach(add);
    map.addLayer({ id: 'feats', type: 'line', source: 'feats', paint: { 'line-color': ['match', ['get', 'k'], 'green', '#9ef01a', 'bunker', '#f4e4b0', 'water', '#5ec8ff', 'fairway', '#c6f5a0', '#ffffff'], 'line-width': 1.3, 'line-opacity': ['match', ['get', 'k'], 'fairway', 0.45, 0.8] } });
    map.addLayer({ id: 'pattern-f', type: 'fill', source: 'pattern', paint: { 'fill-color': '#ffd23f', 'fill-opacity': 0.16 } });
    map.addLayer({ id: 'pattern-l', type: 'line', source: 'pattern', paint: { 'line-color': '#ffd23f', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    map.addLayer({ id: 'arcs', type: 'line', source: 'arcs', paint: { 'line-color': '#ffffff', 'line-width': ['case', ['==', ['get', 'major'], 1], 1.6, 1], 'line-opacity': 0.55 } });
    map.addLayer({ id: 'hole', type: 'line', source: 'hole', paint: { 'line-color': '#ffffff', 'line-width': 1.5, 'line-opacity': 0.5, 'line-dasharray': [2, 3] } });
    map.addLayer({ id: 'shots-case', type: 'line', source: 'shots', paint: { 'line-color': '#0a110d', 'line-width': 5, 'line-opacity': 0.6 } });
    map.addLayer({ id: 'shots', type: 'line', source: 'shots', paint: { 'line-color': ['get', 'col'], 'line-width': 3 } });
    map.addLayer({ id: 'topin', type: 'line', source: 'topin', paint: { 'line-color': '#ffd23f', 'line-width': 2, 'line-dasharray': [1.5, 1.5] } });
    map.addLayer({ id: 'ghostline', type: 'line', source: 'ghostline', paint: { 'line-color': '#ffd23f', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
    map.addLayer({ id: 'measure', type: 'line', source: 'measure', paint: { 'line-color': '#7fdcff', 'line-width': 2.5 } });
    mapReady = true; applyOutlines(); drawHole(true);
  });
  map.on('click', onMapClick);
  new ResizeObserver(() => map && map.resize()).observe($('#map'));
}
function applyOutlines() { if (mapReady) map.setLayoutProperty('feats', 'visibility', S.settings.outlines ? 'visible' : 'none'); }

function clearMarkers() { markers.forEach(m => m.remove()); markers = []; }
function addMarker(p, html, cls, opts = {}) {
  const el = document.createElement('div'); el.className = 'mk ' + cls; el.innerHTML = html;
  if (opts.title) el.title = opts.title;
  const m = new maplibregl.Marker({ element: el, draggable: !!opts.drag, anchor: opts.anchor || 'center' }).setLngLat(p).addTo(map);
  if (opts.drag) m.on('dragend', () => { hideReadout(); const ll = m.getLngLat(); opts.drag(Geo.round6([ll.lng, ll.lat])); });
  if (opts.live) m.on('drag', () => { const ll = m.getLngLat(); showReadout([ll.lng, ll.lat], opts.live([ll.lng, ll.lat])); });
  markers.push(m); return m;
}
let readMk = null;
function showReadout(p, text) {
  if (!readMk) { const el = document.createElement('div'); el.className = 'lbl rd'; readMk = new maplibregl.Marker({ element: el, offset: [0, -38] }).setLngLat(p).addTo(map); }
  readMk.setLngLat(p); readMk.getElement().textContent = text;
}
function hideReadout() { if (readMk) { readMk.remove(); readMk = null; } }
function addLabel(p, text, cls = '') {
  const el = document.createElement('div'); el.className = 'lbl ' + cls; el.textContent = text;
  markers.push(new maplibregl.Marker({ element: el }).setLngLat(p).addTo(map));
}
const FLAG = '<svg viewBox="0 0 30 38"><path d="M6 37V3" stroke="#fff" stroke-width="2.5"/><path d="M7 3l19 7-19 7z" fill="#ffd23f"/></svg>';

// Fit points with the hole running bottom (tee) to top (green).
function fitRotated(pts, bearing) {
  if (!pts.length) return;
  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;
  const wide = innerWidth >= 900;
  const sheet = $('#sheet').getBoundingClientRect();
  const pad = { top: 80, bottom: wide ? 30 : Math.min(sheet.height, H * .55) + 24, left: 30, right: wide ? sheet.width + 64 : 64 };
  const b = bearing * Math.PI / 180, cos = Math.cos(b), sin = Math.sin(b);
  const mc = pts.map(p => maplibregl.MercatorCoordinate.fromLngLat(p));
  const rot = mc.map(m => [m.x * cos + m.y * sin, -m.x * sin + m.y * cos]);
  const xs = rot.map(r => r[0]), ys = rot.map(r => r[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const mx = cx * cos - cy * sin, my = cx * sin + cy * cos;
  const center = new maplibregl.MercatorCoordinate(mx, my).toLngLat();
  const aw = Math.max(W - pad.left - pad.right, 80), ah = Math.max(H - pad.top - pad.bottom, 80);
  const z = Math.log2(Math.min(aw / Math.max(x1 - x0, 1e-9), ah / Math.max(y1 - y0, 1e-9)) / 512);
  map.jumpTo({ center, zoom: Math.min(Math.max(z, 14), 18.6), bearing, padding: pad });
}

// ---------- play ----------
function holeState(n) {
  const r = R(); let h = r.holes[n];
  if (!h) { h = r.holes[n] = { par: null, shots: [], putts: [], green: null, done: false, pin: null, aim: null }; }
  const ch = courseHole(n);
  if (!h.pin && ch.line) initFromLine(h, ch);
  if (!h.par && ch.par) h.par = ch.par;
  return h;
}
function courseHole(n) {
  const c = C(); let ch = c.holes.find(x => x.n === n);
  if (!ch) { ch = { n, par: null, line: null }; c.holes.push(ch); c.holes.sort((a, b) => a.n - b.n); }
  return ch;
}
function initFromLine(h, ch) {
  const l = ch.line;
  h.pin = Course.defaultPin(C(), l);
  h.aim = l.length > 2 ? l[1] : h.pin;
  if (!h.shots.length) h.shots.push({ start: l[0], lie: 'tee', club: '', pen: 0 });
  if (!h.par) h.par = ch.par || Course.guessPar(Geo.lineLen(l));
}
const ballPos = h => h.done ? h.pin : (h.green || (h.shots.length ? h.shots[h.shots.length - 1].start : null));

function enterPlay() {
  const r = R();
  $('#playempty').hidden = true;
  ensureMap();
  if (!map) return;
  if (pickMode) { renderPick(); return; }
  $('#crosshair').hidden = true;
  if (!r || r.finished) {
    $('#topbar').innerHTML = ''; $('#sheet').innerHTML = '';
    $('#playempty').hidden = false;
    $('#playempty').innerHTML = `<div><h2>No round in progress</h2><p class="mute">Start one to put each hole on the map.</p><button class="btn pri" id="peStart">Start a round</button></div>`;
    $('#peStart').onclick = coursePicker;
    return;
  }
  if (curHole < r.start || curHole > r.end) curHole = r.lastHole || r.start;
  syncGpsBtn(); keepAwake();
  if (S.settings.gps) geoGranted().then(ok => { if (ok) startGps(false); });
  setTimeout(() => { map.resize(); drawHole(true); }, 0);
}

function drawHole(fit, keepSheet) {
  if (!mapReady || view !== 'play' || pickMode) return;
  const r = R(); if (!r) return;
  const c = C(), n = curHole, ch = courseHole(n), h = holeState(n);
  r.lastHole = n;
  clearMarkers();
  if (shownCourse !== c.id) {
    const fs = []; Object.entries(c.feats).forEach(([k, rings]) => rings.forEach(rg => fs.push(F({ type: 'LineString', coordinates: rg }, { k }))));
    setData('feats', fs); shownCourse = c.id;
  }
  setData('hole', ch.line ? [F({ type: 'LineString', coordinates: ch.line })] : []);
  setup = ch.line ? null : (setup && setup.n === n ? setup : { n, tee: null });
  const a = SG.analyze(h);
  // shot segments
  const pts = h.shots.map(s => s.start);
  if (h.green) pts.push(h.green);
  if (h.done) pts.push(h.pin);
  const segs = [];
  for (let i = 1; i < pts.length; i++) {
    const s = a.seq[i - 1], sg = s ? s.sg : null;
    segs.push(F({ type: 'LineString', coordinates: [pts[i - 1], pts[i]] }, { col: sg == null ? '#ffffff' : sg >= 0.1 ? '#4ade80' : sg <= -0.3 ? '#ff6b5b' : '#ffffff' }));
    if (!(h.done && i === pts.length - 1 && h.green)) addLabel(Geo.mid(pts[i - 1], pts[i]), Math.round(Geo.yds(pts[i - 1], pts[i])) + ' y');
  }
  setData('shots', segs);
  // markers
  const cur = h.done ? -1 : (h.green ? -2 : h.shots.length - 1);
  h.shots.forEach((s, i) => addMarker(s.start, i === 0 ? 'T' : String(i + 1), (i === 0 ? 'tee' : '') + (i === cur ? ' cur' : ''), {
    title: i === 0 ? 'Tee (drag to your tee box)' : `Shot ${i + 1} played from here`,
    live: p => (i > 0 ? Math.round(Geo.yds(h.shots[i - 1].start, p)) + ' y · ' : '') + Math.round(Geo.yds(p, h.pin)) + ' to pin',
    drag: p => { s.start = p; if (i === 0) h.tee = p; if (i > 0 && s.lieAuto !== false) { const l = Course.lieAt(c, p); if (l && l !== 'green' && l !== 'water') s.lie = l; } changed(); }
  }));
  if (h.green) addMarker(h.green, 'P', 'grn' + (cur === -2 ? ' cur' : ''), { title: 'On the green', live: p => Math.round(Geo.yds(p, h.pin) * 3) + ' ft to pin', drag: p => { h.green = p; if (h.puttAuto) h.putts[0] = Math.max(1, Math.round(Geo.yds(p, h.pin) * 3)); changed(); } });
  if (h.pin) addMarker(h.pin, FLAG, 'flag', { anchor: 'bottom', title: 'Pin (drag to today\'s hole location)', live: p => Math.round(Geo.yds(ballPos(h) || p, p)) + ' y from ball', drag: p => { h.pin = p; if (h.green && h.puttAuto) h.putts[0] = Math.max(1, Math.round(Geo.yds(h.green, p) * 3)); changed(); } });
  // line to the pin from the current ball
  const bp = ballPos(h);
  if (bp && h.pin && !h.done) {
    setData('topin', [F({ type: 'LineString', coordinates: [bp, h.pin] })]);
    if (!placing(h)) addLabel(Geo.mid(bp, h.pin), h.green ? `${h.putts[h.putts.length - 1] || Math.round(Geo.yds(bp, h.pin) * 3)} ft` : `${Math.round(Geo.yds(bp, h.pin))} y to pin`, 'pin');
  } else setData('topin', []);
  ghostMk = null; setData('ghostline', []); setData('arcs', []);
  if (placing(h)) {
    const key = `${r.id}:${n}:${h.shots.length}`;
    if (!ghost || ghost.key !== key) ghost = { key, p: defaultGhost(h), moved: false };
    drawArcs(h);
    drawHazards(h, meNear(h) ? me.p : bp);
    const el = document.createElement('div'); el.className = 'ghost';
    el.innerHTML = '<div class="gl"><b></b><span></span></div><div class="gb"></div>';
    ghostMk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(ghost.p).addTo(map);
    ghostMk.on('drag', () => { const ll = ghostMk.getLngLat(); updateGhost([ll.lng, ll.lat], false); });
    ghostMk.on('dragend', () => { ghost.moved = true; buzz(); refreshPrompt(); });
    markers.push(ghostMk);
  }
  renderYard(h);
  // measure
  if (measureOn && measure && bp && h.pin) {
    setData('measure', [F({ type: 'LineString', coordinates: [bp, measure, h.pin] })]);
    addMarker(measure, '', 'ms', { drag: p => { measure = p; drawHole(false); } });
    addLabel(Geo.mid(bp, measure), Math.round(Geo.yds(bp, measure)) + ' y', 'ms');
    addLabel(Geo.mid(measure, h.pin), Math.round(Geo.yds(measure, h.pin)) + ' y', 'ms');
  } else setData('measure', []);
  // your tee pattern, shown while on the tee of a par 4 or 5
  setData('pattern', []);
  if (S.settings.pattern && h.shots.length === 1 && !h.green && !h.done && (h.par || 4) >= 4 && h.aim) drawPattern(h);
  if (setup && setup.tee) addMarker(setup.tee, 'T', 'tee', {});
  renderTop(); if (!keepSheet) renderSheet(a);
  if (ghostMk) updateGhost(ghost.p, false);
  if (fit) fitHole();
}

function drawPattern(h) {
  const data = SG.collect(S.rounds);
  let pts = SG.teePattern(data, 'Dr'), label = 'driver';
  if (pts.length < 5) { pts = SG.teePattern(data); label = 'tee shots'; }
  if (pts.length < 5) return;
  const mA = SG.mean(pts.map(p => p.along)), mL = SG.mean(pts.map(p => p.lat));
  const sA = Math.max(SG.sd(pts.map(p => p.along)), 6), sL = Math.max(SG.sd(pts.map(p => p.lat)), 5), k = 1.79;
  const tee = h.shots[0].start, t = Geo.enu(tee, h.aim), L = Math.hypot(...t), u = [t[0] / L, t[1] / L], rt = [u[1], -u[0]];
  const ring = [];
  for (let i = 0; i <= 48; i++) {
    const th = i / 48 * 2 * Math.PI, al = mA + k * sA * Math.cos(th), la = mL + k * sL * Math.sin(th);
    ring.push(Geo.fromEnu(tee, [u[0] * al + rt[0] * la, u[1] * al + rt[1] * la]));
  }
  setData('pattern', [F({ type: 'Polygon', coordinates: [ring] })]);
  addLabel(Geo.fromEnu(tee, [u[0] * (mA + k * sA) + rt[0] * mL, u[1] * (mA + k * sA) + rt[1] * mL]), `Your ${label}: 80% land here (${pts.length})`);
}

function fitHole() {
  const ch = courseHole(curHole), h = holeState(curHole);
  if (!ch.line) { const c = C(); map.jumpTo({ center: c.center, zoom: 16, bearing: 0, padding: { top: 80, bottom: 200, left: 20, right: 20 } }); return; }
  const pts = ch.line.concat(h.shots.map(s => s.start), [h.pin, h.green].filter(Boolean));
  fitRotated(pts, Geo.azimuth(ch.line[0], h.pin || ch.line[ch.line.length - 1]));
}
// Frame what's left to play: current ball to the pin, ball at the bottom.
function fitAhead() {
  const h = holeState(curHole), ch = courseHole(curHole), bp = ballPos(h);
  if (!bp || !h.pin || h.done || !ch.line || (h.shots.length <= 1 && !h.green)) return fitHole();
  const left = Geo.yds(bp, h.pin);
  const ahead = ch.line.filter(p => Geo.yds(p, h.pin) < left);
  const pad = Math.max(25 - left / 3, 0); // keep a sensible minimum frame near the green
  const t = Geo.enu(bp, h.pin), L = Math.hypot(t[0], t[1]) || 1;
  const beyond = Geo.fromEnu(bp, [t[0] / L * (L + 12 + pad), t[1] / L * (L + 12 + pad)]);
  fitRotated([bp, h.pin, beyond].concat(ahead), Geo.azimuth(bp, h.pin));
}

function changed() { save(); drawHole(false); }

// ---------- ball placement, live GPS and yardages ----------
let lastFeedback = null;
let ghost = null, ghostMk = null, me = null, meMk = null, gpsWatch = null, wake = null;
const placing = h => !!(h && h.pin && !h.done && !h.green && !setup && !measureOn && h.shots.length);
const meNear = h => !!(me && Date.now() - me.t < 60000 && h && h.pin && Geo.yds(me.p, h.pin) < 700);
const LIE_TXT = { green: 'On the green', sand: 'Bunker', water: 'Water', fairway: 'Fairway', rough: 'Rough' };
const buzz = () => { try { navigator.vibrate && navigator.vibrate(12); } catch (e) { /* not supported */ } };
const lieFor = (p, h) => Course.lieAt(C(), p) || (Geo.yds(p, h.pin) <= 12 ? 'green' : 'fairway');

// Where the ball probably is: your GPS spot if you're out on the hole, else your usual drive, else near the green.
function defaultGhost(h) {
  const bp = ballPos(h), left = Geo.yds(bp, h.pin);
  if (meNear(h) && Geo.yds(me.p, bp) > 15) return me.p;
  if (h.shots.length === 1 && (h.par || 4) >= 4 && h.aim) {
    const pts = SG.teePattern(SG.collect(S.rounds));
    const d = pts.length >= 3 ? SG.mean(pts.map(x => x.along)) : 230;
    return Geo.round6(Geo.toward(bp, h.aim, Math.max(Math.min(d, left - 25), 30)));
  }
  if (left <= 250) return Geo.round6(Geo.toward(bp, h.pin, Math.max(left - Math.min(10, left / 4), 1)));
  return Geo.round6(Geo.toward(bp, h.pin, 220));
}

function updateGhost(p, moveMarker) {
  const h = holeState(curHole); if (!ghost || !h.pin) return;
  ghost.p = Geo.round6(p);
  const bp = ballPos(h), lie = lieFor(ghost.p, h), d = Math.round(Geo.yds(bp, ghost.p)), toPin = Geo.yds(ghost.p, h.pin);
  const sub = lie === 'green' ? `${LIE_TXT[lie]} · ${Math.round(toPin * 3)} ft` : `${LIE_TXT[lie]} · ${Math.round(toPin)} to pin`;
  if (ghostMk) {
    if (moveMarker) ghostMk.setLngLat(ghost.p);
    const el = ghostMk.getElement();
    el.querySelector('b').textContent = d + ' y';
    el.querySelector('span').textContent = sub;
    el.classList.toggle('wet', lie === 'water');
    el.classList.toggle('below', map.project(ghost.p).y < 190);
  }
  setData('ghostline', [F({ type: 'LineString', coordinates: [bp, ghost.p] })]);
  const btn = $('#setBtn'); if (btn) btn.textContent = `Set ball · ${d} y · ${LIE_TXT[lie]}`;
}
function placePrompt(h) {
  const n = h.shots.length;
  if (meNear(h) && !(ghost && ghost.moved)) return 'Walk to your ball, then tap Set ball (or drag it)';
  return `Drag the ball to where ${n === 1 ? 'your tee shot' : 'shot ' + n} finished`;
}
function refreshPrompt() { const el = $('#sheet .prompt span:last-child'); if (el) el.textContent = placePrompt(holeState(curHole)); }

// Distance rings every 50, 25 or 10 yards from your ball, pointed down the hole.
function drawArcs(h) {
  const bp = ballPos(h), tgt = h.shots.length === 1 && (h.par || 4) >= 4 && h.aim ? h.aim : h.pin;
  const left = Geo.yds(bp, h.pin), step = left > 220 ? 50 : left > 90 ? 25 : 10, feats = [];
  for (let rr = step; rr <= Math.min(left + step, 400); rr += step) {
    const line = []; for (let a = -30; a <= 30; a += 3) line.push(Geo.toward(bp, tgt, rr, a));
    feats.push(F({ type: 'LineString', coordinates: line }, { major: rr % (step * 2) === 0 ? 1 : 0 }));
    addLabel(Geo.toward(bp, tgt, rr, 34), String(rr), 'arc');
  }
  setData('arcs', feats);
}

// Bunkers and water between you and the pin, labelled "yards to reach - yards to carry".
function drawHazards(h, from) {
  const c = C(), L = Geo.yds(from, h.pin), out = [];
  ['bunker', 'water'].forEach(k => (c.feats[k] || []).forEach(ring => {
    let ds = Geo.rayHits(from, h.pin, ring).filter(t => t < L + 5);
    if (!ds.length) ds = ring.map(p => Geo.alongLine(from, p, h.pin)).filter(o => o.along > 0 && o.along < L + 5 && Math.abs(o.lat) < 35).map(o => o.along);
    if (!ds.length) return;
    out.push({ k, reach: Math.min(...ds), carry: Math.max(...ds), at: Geo.centroid(ring) });
  }));
  out.filter(z => z.carry > 15).sort((a, b) => a.reach - b.reach).slice(0, 5)
    .forEach(z => addLabel(z.at, `${Math.round(z.reach)}-${Math.round(z.carry)}`, 'hz ' + z.k));
}

function greenRing(h) {
  const gs = C().feats.green || [];
  return gs.find(r => Geo.inRing(h.pin, r)) || gs.filter(r => Geo.yds(Geo.centroid(r), h.pin) < 40).sort((a, b) => Geo.yds(Geo.centroid(a), h.pin) - Geo.yds(Geo.centroid(b), h.pin))[0] || null;
}
// Front / pin / back of the green, from you (GPS on and near the hole) or from your ball.
function renderYard(h) {
  const el = $('#yard');
  if (!h || !h.pin || h.done || h.green || setup || !h.shots.length) { el.hidden = true; return; }
  const useMe = meNear(h), from = useMe ? me.p : ballPos(h), g = greenRing(h);
  let f = null, b = null;
  if (g && !Geo.inRing(from, g)) { const hits = Geo.rayHits(from, h.pin, g); if (hits.length) { f = hits[0]; b = hits[hits.length - 1]; } }
  el.hidden = false;
  el.innerHTML = `<div><span>Back</span><b>${b == null ? '-' : Math.round(b)}</b></div><div class="pin"><span>Pin</span><b>${Math.round(Geo.yds(from, h.pin))}</b></div><div><span>Front</span><b>${f == null ? '-' : Math.round(f)}</b></div><small>${useMe ? 'from you' : 'from ball'}</small>`;
}

function clubAverages() {
  const out = {};
  SG.collect(S.rounds).shots.forEach(s => {
    if (s.t !== 'shot' || !s.club || !s.end || s.pen || s.cat === 'ARG') return;
    (out[s.club] = out[s.club] || []).push(Geo.yds(s.start, s.end));
  });
  Object.keys(out).forEach(k => { const a = out[k]; out[k] = { avg: SG.mean(a), n: a.length }; });
  return out;
}
function clubSuggestion(h) {
  const avg = clubAverages(), left = Geo.yds(ballPos(h), h.pin);
  const known = Object.entries(avg).filter(([, v]) => v.n >= 2);
  if (!known.length) return 'Tap the club you hit. After a few rounds you get club suggestions from your own distances.';
  if (h.shots.length === 1 && (h.par || 4) >= 4) {
    const dr = avg.Dr && avg.Dr.n >= 2 ? avg.Dr : null;
    return dr ? `Your driver averages ${Math.round(dr.avg)} y (${dr.n} shots). ${Math.round(left)} y to the pin.` : `${Math.round(left)} y to the pin.`;
  }
  const best = known.sort((a, b) => Math.abs(a[1].avg - left) - Math.abs(b[1].avg - left))[0];
  return `${Math.round(left)} y to the pin. Your ${best[0]} averages ${Math.round(best[1].avg)} y (${best[1].n} shots).`;
}

function startGps(announce) {
  if (gpsWatch != null || !navigator.geolocation) return;
  gpsWatch = navigator.geolocation.watchPosition(pos => {
    const first = !me;
    me = { p: Geo.round6([pos.coords.longitude, pos.coords.latitude]), acc: pos.coords.accuracy, t: Date.now() };
    if (!mapReady) return;
    if (!meMk) { const el = document.createElement('div'); el.className = 'me'; meMk = new maplibregl.Marker({ element: el }).setLngLat(me.p).addTo(map); }
    else meMk.setLngLat(me.p);
    const r = R(); if (!r || view !== 'play' || pickMode) return;
    const h = holeState(curHole);
    renderYard(h);
    if (ghost && !ghost.moved && placing(h) && meNear(h) && Geo.yds(me.p, ballPos(h)) > 15) updateGhost(me.p, true);
    if (first) { refreshPrompt(); if (announce) toast(meNear(h) ? 'GPS on. Yardages are from you. Walk to your ball and tap Set ball.' : 'GPS on, but you look far from this hole, so yardages stay from your ball.', 5000); }
  }, err => {
    // Only a refused permission turns GPS off; brief signal drop-outs are normal on a course.
    if (err.code === 1) { toast('Location is blocked for this site. Allow it in your browser settings to use GPS.', 5000); stopGps(); S.settings.gps = false; save(); syncGpsBtn(); }
    else if (!me) toast('Waiting for a GPS signal...');
  },
  { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
}
function stopGps() {
  if (gpsWatch != null && navigator.geolocation) navigator.geolocation.clearWatch(gpsWatch);
  gpsWatch = null; me = null;
  if (meMk) { meMk.remove(); meMk = null; }
}
function syncGpsBtn() { const b = $('[data-tool=gps]'); if (b) { b.classList.toggle('on', !!S.settings.gps); b.title = S.settings.gps ? 'GPS on (tap to turn off)' : 'Turn on GPS'; } }

// Keep the phone screen on while playing.
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { wake = null; }
}
function releaseWake() { if (wake) { wake.release().catch(() => {}); wake = null; } }
document.addEventListener('visibilitychange', () => { if (view === 'play' && R()) keepAwake(); });

function holePicker() {
  const r = R(), cells = [];
  for (let n = r.start; n <= r.end; n++) {
    const h = r.holes[n], a = h && h.done && h.pin ? SG.analyze(h) : null, d = a ? a.strokes - h.par : null;
    const par = (h && h.par) || courseHole(n).par || '?';
    cells.push(`<button data-go="${n}" class="${n === curHole ? 'on' : ''}"><b>${n}</b><span class="${d == null ? 'mute' : d < 0 ? 'sc-b' : d === 1 ? 'sc-bo' : d > 1 ? 'sc-d' : ''}">${a ? a.strokes + ' (' + toParStr(d) + ')' : 'Par ' + par}</span></button>`);
  }
  modal(`<h2>Go to hole</h2><div class="hgrid">${cells.join('')}</div><div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" id="hpClose">Close</button></div>`);
  $('.hgrid').onclick = e => { const b = e.target.closest('[data-go]'); if (b) { closeModal(); goHole(+b.dataset.go); } };
  $('#hpClose').onclick = closeModal;
}

function renderTop() {
  const r = R(), h = holeState(curHole), ch = courseHole(curHole);
  const len = ch.line ? Math.round(Geo.lineLen(ch.line)) : null;
  let strokes = 0, par = 0, thru = 0;
  for (let n = r.start; n <= r.end; n++) { const x = r.holes[n]; if (x && x.done && x.pin) { strokes += SG.analyze(x).strokes; par += x.par; thru++; } }
  $('#topbar').innerHTML = `<div class="hbar">
    <button class="nav" data-nav="-1" ${curHole <= r.start ? 'disabled' : ''} aria-label="Previous hole"><svg viewBox="0 0 24 24"><path d="m15 5-7 7 7 7"/></svg></button>
    <div class="hinfo"><button class="hn" data-pick aria-label="Choose a hole">Hole ${curHole}<svg viewBox="0 0 24 24"><path d="m7 10 5 5 5-5"/></svg></button><div class="hm"><button class="parchip" data-par title="Tap to change par">Par ${h.par || '?'}</button>${len ? ` · ${len} y` : ''}${ch.hcp ? ` · HCP ${ch.hcp}` : ''}</div></div>
    <button class="nav" data-nav="1" ${curHole >= r.end ? 'disabled' : ''} aria-label="Next hole"><svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg></button>
  </div><div class="scorebox"><b>${thru ? toParStr(strokes - par) : 'E'}</b><span>${thru ? 'thru ' + thru : 'to par'}</span></div>`;
}
$('#topbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.nav) goHole(curHole + Number(b.dataset.nav));
  if (b.hasAttribute('data-pick')) holePicker();
  if (b.hasAttribute('data-par')) {
    const h = holeState(curHole), ch = courseHole(curHole);
    h.par = h.par === 3 ? 4 : h.par === 4 ? 5 : 3; ch.par = h.par; ch.parSet = true; ch.parGuessed = false; changed();
  }
});
function goHole(n) { const r = R(); if (n < r.start || n > r.end) return; curHole = n; measure = null; save(); drawHole(true); }

function lieSelect(s, i) {
  return `<select data-act="lie" data-i="${i}" aria-label="Lie for shot ${i + 1}">${Object.entries(SG.LIES).map(([k, v]) => `<option value="${k}" ${s.lie === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
}
function clubSelect(s, i) {
  return `<select data-act="club" data-i="${i}" aria-label="Club for shot ${i + 1}"><option value="">Club</option>${CLUBS.map(c => `<option ${s.club === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
}

function renderSheet(a) {
  const h = holeState(curHole), r = R();
  if (setup) {
    $('#sheet').innerHTML = `<div class="prompt"><span class="dot"></span>${setup.tee ? 'Now tap the middle of the green' : `Hole ${curHole} isn't mapped yet: tap the tee box`}</div>
      <p class="small mute">You only do this once per hole; it's saved to the course. Zoom and pan the satellite view to find it.</p>
      <div class="actions">${setup.tee ? '<button class="btn" data-act="setupUndo">Redo tee</button>' : ''}<button class="btn" data-act="fit">Show whole course</button></div>`;
    return;
  }
  const rows = a.seq.map(s => {
    if (s.t === 'shot') {
      const i = s.i, sh = h.shots[i];
      return `<div class="shot"><span class="n">${i === 0 ? 'T' : i + 1}</span>${i === 0 ? '<span class="fix">Tee</span>' : lieSelect(sh, i)}<span class="d">${Math.round(s.yd)}y</span>${clubSelect(sh, i)}<button class="pen ${sh.pen ? 'on' : ''}" data-act="pen" data-i="${i}" title="Penalty stroke after this shot" aria-pressed="${!!sh.pen}">+1</button><span class="sg ${SG.cls(s.sg)}">${SG.fmt(s.sg)}</span></div>`;
    }
    const i = s.i, last = i === h.putts.length - 1;
    return `<div class="shot putt"><span class="n">P${i + 1}</span><span class="fix">Putt from</span><input type="number" inputmode="decimal" min="0" step="1" data-act="putt" data-i="${i}" value="${esc(h.putts[i] ?? '')}" placeholder="ft" aria-label="Putt ${i + 1} distance in feet"><span class="fix">ft</span><span></span><span class="sg ${SG.cls(s.sg)}">${SG.fmt(s.sg)}</span></div>`;
  }).join('');
  let prompt = '', actions = '', extra = '';
  const fb = !h.done && lastFeedback && lastFeedback.key === `${curHole}:${h.shots.length}:${h.green ? 1 : 0}` ? `<div class="fb ${SG.cls(lastFeedback.sg)}">${esc(lastFeedback.text)}</div>` : '';
  if (h.done) {
    const t = SG.catTotals(a.seq), d = a.strokes - h.par;
    extra = `<div class="hsum"><div class="top"><span class="big num">${a.strokes}</span><span><b>${SG.scoreName(d)}</b></span><span class="num ${SG.cls(Object.values(t).reduce((x, y) => x + y, 0))}" style="font-size:22px;font-weight:700">${SG.fmt(Object.values(t).reduce((x, y) => x + y, 0))}</span></div>
      <div class="cats">${Object.entries(t).map(([k, v]) => `<div><b class="${SG.cls(v)}">${a.seq.some(s => s.cat === k) ? SG.fmt(v) : '-'}</b><span>${SG.CAT_NAMES[k]}</span></div>`).join('')}</div>
      <div class="tip">${esc(SG.holeTip(h, a))}</div></div>`;
    actions = `<button class="btn" data-act="undo">Undo</button>${curHole < r.end ? `<button class="btn pri" data-act="next">Next hole</button>` : `<button class="btn pri" data-act="finish">Finish round</button>`}`;
  } else if (h.green) {
    const last = h.putts.length - 1, v = parseFloat(h.putts[last]);
    prompt = `Putt ${last + 1} from ${isFinite(v) ? v + ' ft' : '? ft'}: did it go in?`;
    extra = fb;
    actions = `<button class="btn pri" data-act="holed" ${isFinite(v) && v > 0 ? '' : 'disabled'}>Holed</button><button class="btn" data-act="missed" ${isFinite(v) && v > 0 ? '' : 'disabled'}>Missed</button><button class="btn" data-act="undo">Undo</button><button class="btn ghost sm" data-act="fringe">Not on green</button>`;
  } else {
    const n = h.shots.length, cur = h.shots[n - 1];
    prompt = placePrompt(h);
    extra = `${fb}<button class="btn pri setb" id="setBtn" data-act="set">Set ball</button>
      <div class="clubl">Club for ${n === 1 ? 'your tee shot' : 'shot ' + n}</div>
      <div class="clubs scroll">${CLUBS.map(c => `<button data-act="clubchip" data-c="${c}" class="${cur.club === c ? 'on' : ''}" aria-pressed="${cur.club === c}">${c}</button>`).join('')}</div>
      <p class="sugg">${esc(clubSuggestion(h))}</p>`;
    actions = `<button class="btn" data-act="undo" ${n <= 1 ? 'disabled' : ''}>Undo</button><button class="btn" data-act="rehit" title="Out of bounds or lost: stroke and distance">OB / lost</button><button class="btn" data-act="holeout">Holed it</button>`;
  }
  $('#sheet').innerHTML = `${prompt ? `<div class="prompt"><span class="dot"></span><span>${esc(prompt)}</span></div>` : ''}${extra}${placing(h) ? `<div class="actions" style="margin-bottom:10px">${actions}</div>` : ''}<div class="shots">${rows}</div>
    ${!h.done && h.green ? '<p class="small mute" style="margin-top:-4px">Missed? Type how far the next putt is, then tap Holed or Missed again.</p>' : ''}
    ${placing(h) ? '' : `<div class="actions">${actions}</div>`}
    ${placing(h) ? '<p class="note" style="margin-top:10px">Drag the yellow ball, or tap the map to move it. Rings show distance from your ball, hazard labels show yards to reach and carry. Lies fill in from the course map; change them in the list if they are wrong.</p>' : ''}`;
}

$('#sheet').addEventListener('change', e => {
  const t = e.target, h = holeState(curHole), i = +t.dataset.i;
  if (t.dataset.act === 'lie') { h.shots[i].lie = t.value; h.shots[i].lieAuto = false; changed(); }
  if (t.dataset.act === 'club') { h.shots[i].club = t.value; changed(); }
  if (t.dataset.act === 'putt') { save(); drawHole(false, true); }
});
$('#sheet').addEventListener('input', e => {
  const t = e.target; if (t.dataset.act !== 'putt') return;
  const h = holeState(curHole), i = +t.dataset.i, v = parseFloat(t.value);
  h.putts[i] = isFinite(v) && v > 0 ? v : ''; if (i === 0) h.puttAuto = false;
  const ok = isFinite(v) && v > 0 && i === h.putts.length - 1;
  $$('#sheet [data-act=holed],#sheet [data-act=missed]').forEach(b => b.disabled = !ok);
  const pr = $('#sheet .prompt'); if (pr && i === h.putts.length - 1) pr.lastChild.textContent = `Putt ${i + 1} from ${ok ? v + ' ft' : '? ft'}: did it go in?`;
});
$('#sheet').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const h = holeState(curHole), act = b.dataset.act, i = +b.dataset.i;
  if (act === 'set') { if (ghost) { const p = ghost.p; buzz(); addBall(p); } return; }
  if (act === 'clubchip') {
    const cur = h.shots[h.shots.length - 1]; cur.club = cur.club === b.dataset.c ? '' : b.dataset.c; save();
    $$('#sheet .clubs button').forEach(x => { const on = x.dataset.c === cur.club; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    const sel = $(`#sheet select[data-act=club][data-i="${h.shots.length - 1}"]`); if (sel) sel.value = cur.club;
    return;
  }
  if (act === 'pen') { h.shots[i].pen = h.shots[i].pen ? 0 : 1; changed(); }
  else if (act === 'undo') undo(h);
  else if (act === 'rehit') {
    const last = h.shots[h.shots.length - 1];
    last.pen = 1; h.shots.push({ start: last.start, lie: last.lie === 'tee' ? 'tee' : last.lie, club: '', pen: 0, lieAuto: false });
    changed(); toast('Penalty added. Playing again from the same spot (stroke and distance).');
  }
  else if (act === 'holeout') { h.done = true; h.green = null; h.putts = []; finishHole(h); }
  else if (act === 'holed') { h.done = true; finishHole(h); }
  else if (act === 'missed') { h.putts.push(''); save(); drawHole(false); const inp = $$('#sheet input[data-act=putt]'); inp[inp.length - 1]?.focus(); }
  else if (act === 'fringe') { h.shots.push({ start: h.green, lie: 'rough', club: '', pen: 0, lieAuto: false }); h.green = null; h.putts = []; changed(); toast('Changed to a fringe or rough shot. Use Holed it if you putted it in, or tap where it finished.'); }
  else if (act === 'next') goHole(curHole + 1);
  else if (act === 'finish') finishRound();
  else if (act === 'setupUndo') { setup.tee = null; drawHole(false); }
  else if (act === 'fit') { map.jumpTo({ center: C().center, zoom: 15.5, bearing: 0 }); }
});

function undo(h) {
  if (h.done) h.done = false;
  else if (h.green && h.putts.length > 1) h.putts.pop();
  else if (h.green) { h.green = null; h.putts = []; }
  else if (h.shots.length > 1) { const s = h.shots.pop(); const prev = h.shots[h.shots.length - 1]; if (prev && prev.pen && s.start[0] === prev.start[0] && s.start[1] === prev.start[1]) prev.pen = 0; }
  changed();
}

function finishHole(h) {
  save(); drawHole(false); fitHole();
  $('#sheet').scrollTop = 0;
}

async function finishRound() {
  const r = R();
  const open = []; for (let n = r.start; n <= r.end; n++) if (!(r.holes[n] && r.holes[n].done)) open.push(n);
  if (open.length && !(await ask(`Holes ${open.join(', ')} aren't finished. Finish the round anyway? Unfinished holes won't count in stats.`, 'Finish round'))) return;
  r.finished = true; S.active = null; save(); detailId = r.id; show('round');
}

function onMapClick(e) {
  if (e.originalEvent && e.originalEvent.target.closest && e.originalEvent.target.closest('.mk,.ghost')) return;
  const p = Geo.round6([e.lngLat.lng, e.lngLat.lat]);
  if (pickMode) return;
  const r = R(); if (!r || view !== 'play') return;
  if (setup) {
    if (!setup.tee) { setup.tee = p; drawHole(false); return; }
    const ch = courseHole(curHole);
    ch.line = [setup.tee, p]; ch.manual = true; setup = null;
    if (!ch.par) { const y = Geo.yds(ch.line[0], p); ch.par = Course.guessPar(y); ch.parGuessed = true; }
    const h = holeState(curHole); h.pin = null; initFromLine(h, ch); changed(); fitHole();
    toast(`Hole ${curHole} saved: ${Math.round(Geo.lineLen(ch.line))} y. Tap Par at the top if it isn't par ${ch.par}.`, 5000);
    return;
  }
  if (measureOn) { measure = p; drawHole(false); return; }
  if (ghostMk && placing(holeState(curHole))) { ghost.moved = true; updateGhost(p, true); refreshPrompt(); return; }
  addBall(p);
}

function addBall(p) {
  const h = holeState(curHole), c = C();
  if (h.done) return toast('Hole finished. Tap Undo to change it, or drag the markers.');
  if (h.green) return toast('Ball is on the green: enter putts below. Drag the green marker to move it.');
  const prevIdx = h.shots.length - 1;
  let lie = Course.lieAt(c, p);
  if (!lie) lie = Geo.yds(p, h.pin) <= 12 ? 'green' : 'fairway';
  if (lie === 'green') {
    h.green = p; h.putts = [Math.max(1, Math.round(Geo.yds(p, h.pin) * 3))]; h.puttAuto = true;
  } else if (lie === 'water') {
    h.shots[prevIdx].pen = 1;
    h.shots.push({ start: p, lie: 'rough', club: '', pen: 0, lieAuto: true });
    toast('In the water: penalty added. Drag the marker to where you dropped.', 5000);
  } else h.shots.push({ start: p, lie, club: '', pen: 0, lieAuto: true });
  const s = SG.analyze(h).seq[prevIdx];
  lastFeedback = lie !== 'water' && s && s.sg != null ? { text: `${SG.describe(s)}: ${SG.fmt(s.sg)} strokes gained`, sg: s.sg, key: `${curHole}:${h.shots.length}:${h.green ? 1 : 0}` } : null;
  ghost = null;
  save(); drawHole(false); fitAhead();
}

// tools
$('#tools').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !R() || pickMode) return;
  const t = b.dataset.tool;
  if (t === 'fit') fitHole();
  if (t === 'measure') { measureOn = !measureOn; measure = null; b.classList.toggle('on', measureOn); toast(measureOn ? 'Measure on: tap anywhere for distances from your ball and to the pin.' : 'Measure off.'); drawHole(false); }
  if (t === 'gps') {
    if (!navigator.geolocation) return toast('Location is not available here.');
    S.settings.gps = !S.settings.gps; save(); syncGpsBtn();
    if (S.settings.gps) { toast('Turning on GPS...'); startGps(true); } else { stopGps(); toast('GPS off. Distances are from your ball.'); drawHole(false); }
  }
  if (t === 'layers') toggleLayers();
});

function toggleLayers() {
  const L = $('#layers');
  if (!L.hidden) { L.hidden = true; return; }
  const h = holeState(curHole), c = map.getCenter();
  const lat = c.lat.toFixed(6), lng = c.lng.toFixed(6);
  L.innerHTML = `<h4>Satellite imagery</h4>${Object.entries(IMAGERY).map(([k, v]) => `<label><input type="radio" name="img" value="${k}" ${S.settings.imagery === k ? 'checked' : ''}> ${v.name}</label>`).join('')}
    <h4 style="margin-top:10px">Overlays</h4>
    <label><input type="checkbox" id="oOut" ${S.settings.outlines ? 'checked' : ''}> Course outlines (greens, bunkers, water)</label>
    <label><input type="checkbox" id="oPat" ${S.settings.pattern ? 'checked' : ''}> My tee shot pattern</label>
    <h4 style="margin-top:10px">Open this spot in</h4>
    <div class="row"><a class="btn sm" href="https://www.google.com/maps/@${lat},${lng},250m/data=!3m1!1e3" target="_blank" rel="noopener">Google Maps</a><a class="btn sm" href="https://earth.google.com/web/@${lat},${lng},0a,400d,35y,${Math.round(map.getBearing())}h,45t,0r" target="_blank" rel="noopener">Google Earth</a></div>
    <h4 style="margin-top:10px">This hole</h4>
    <div class="row"><button class="btn sm" id="oRemap">Re-map hole ${curHole}</button><button class="btn sm" id="oFinish">Finish round now</button></div>`;
  L.hidden = false;
  L.onchange = e => {
    if (e.target.name === 'img') { S.settings.imagery = e.target.value; setImagery(e.target.value); save(); }
    if (e.target.id === 'oOut') { S.settings.outlines = e.target.checked; applyOutlines(); save(); }
    if (e.target.id === 'oPat') { S.settings.pattern = e.target.checked; save(); drawHole(false); }
  };
  $('#oFinish').onclick = () => { L.hidden = true; finishRound(); };
  $('#oRemap').onclick = async () => {
    if (h.shots.length > 1 || h.green || h.done) return toast('Undo this hole\'s shots first, then re-map it.');
    if (!(await ask(`Re-map hole ${curHole}? You'll tap the tee and then the green.`, 'Re-map'))) return;
    const ch = courseHole(curHole); ch.line = null; R().holes[curHole] = { par: h.par, shots: [], putts: [], green: null, done: false, pin: null, aim: null };
    L.hidden = true; save(); drawHole(false);
  };
}
function setImagery(k) {
  const im = IMAGERY[k] || IMAGERY.esri;
  if (!mapReady) return;
  map.removeLayer('sat'); map.removeSource('sat');
  map.addSource('sat', { type: 'raster', tiles: [im.url], tileSize: 256, maxzoom: im.max, attribution: im.attr });
  map.addLayer({ id: 'sat', type: 'raster', source: 'sat' }, 'feats');
}

// pick a course on the map
function startPick(center) {
  pickMode = { center }; show('play');
}
function renderPick() {
  clearMarkers(); $('#crosshair').hidden = false; $('#playempty').hidden = true;
  $('#topbar').innerHTML = `<div class="hbar" style="padding:8px 12px"><div class="hinfo" style="text-align:left"><div class="hn" style="font-size:20px">Find the course</div><div class="hm">Search a place, or pan and zoom until the course fills the screen</div></div></div>`;
  $('#sheet').innerHTML = `<form class="row" id="pkForm"><input type="search" id="pkQ" class="grow" placeholder="Town or address" aria-label="Town or address"><button class="btn sm">Go</button></form>
    <div class="actions" style="margin-top:10px"><button class="btn pri" id="pkLoad">Load course here</button><button class="btn" id="pkMe">My location</button><button class="btn ghost" id="pkCancel">Cancel</button></div>
    <p class="note" style="margin-top:8px">Loads any holes mapped in OpenStreetMap around the circle. If there are none, you can set up holes yourself as you play.</p>`;
  const go = () => { if (pickMode.center) map.jumpTo({ center: pickMode.center, zoom: 15, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }); };
  if (mapReady) go(); else map.once('load', go);
  $('#pkForm').onsubmit = async e => {
    e.preventDefault(); const q = $('#pkQ').value.trim(); if (!q) return;
    try { const r = await Course.search(q); if (!r.length) return toast('Not found.'); map.jumpTo({ center: [r[0].lon, r[0].lat], zoom: 15 }); } catch (err) { toast('Search failed: ' + err.message); }
  };
  $('#pkMe').onclick = () => navigator.geolocation && navigator.geolocation.getCurrentPosition(p => map.jumpTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 15.5 }), err => toast('Location blocked: ' + err.message));
  $('#pkCancel').onclick = () => { pickMode = null; $('#crosshair').hidden = true; show('home'); };
  $('#pkLoad').onclick = async () => {
    const c = map.getCenter(); const btn = $('#pkLoad'); btn.disabled = true; btn.textContent = 'Loading...';
    try {
      let course = await Course.load({ lat: c.lat, lon: c.lng, name: '' });
      if (!course.mapped) {
        course = Object.assign(Course.blank('', [c.lng, c.lat]), { feats: course.feats, name: course.name === 'Golf course' ? '' : course.name });
      }
      pickMode = null; $('#crosshair').hidden = true;
      if (!course.name) course.name = 'My course ' + (Object.keys(S.courses).length + 1);
      S.courses[course.id] = course; save(); show('home'); holesChooser(course);
    } catch (err) { toast('Could not load: ' + err.message); btn.disabled = false; btn.textContent = 'Load course here'; }
  };
}

// ---------- round detail ----------
function renderRound() {
  const r = S.rounds.find(x => x.id === detailId);
  if (!r) return show('home');
  let last = r.end;
  if (r.finished) { while (last > r.start && !(r.holes[last] && r.holes[last].done)) last--; }
  const holes = []; for (let n = r.start; n <= last; n++) holes.push(n);
  const data = SG.collect([r]), sum = SG.summary(data);
  const others = SG.collect(S.rounds.filter(x => x.id !== r.id)), avg = others.holes.length >= 9 ? SG.summary(others) : null;
  const sc = roundScore(r);
  const cell = (n) => { const h = r.holes[n]; if (!h || !h.done || !h.pin) return '<td>-</td>'; const a = SG.analyze(h), d = a.strokes - h.par; return `<td class="${d < 0 ? 'sc-b' : d === 1 ? 'sc-bo' : d > 1 ? 'sc-d' : ''}">${a.strokes}</td>`; };
  const tips = holes.map(n => { const h = r.holes[n]; if (!h || !h.done || !h.pin) return ''; const a = SG.analyze(h); return `<li><b>Hole ${n}</b> (${a.strokes} on a par ${h.par}): ${esc(SG.holeTip(h, a))}</li>`; }).join('');
  const ins = SG.insights(data, sum);
  $('#v-round').innerHTML = `<div class="wrap">
    <button class="btn ghost sm" id="rdBack">Back to rounds</button>
    <h1 style="margin-top:12px">${sc.strokes || '-'} <span class="mute" style="font-size:28px">${sc.done ? toParStr(sc.strokes - sc.par) : ''}</span></h1>
    <p class="mute">${esc(r.courseName)} · ${fmtDate(r.date)} · ${sc.done} holes played</p>
    <div class="kpis">
      <div class="kpi"><b class="${SG.cls(sum.total)}">${SG.fmt(sum.total * sum.rounds)}</b><span>Strokes gained vs tour</span></div>
      <div class="kpi"><b>${sum.fir == null ? '-' : Math.round(sum.fir * 100) + '%'}</b><span>Fairways</span></div>
      <div class="kpi"><b>${sum.gir == null ? '-' : Math.round(sum.gir * 100) + '%'}</b><span>Greens in regulation</span></div>
      <div class="kpi"><b>${Math.round(sum.putts * sum.rounds)}</b><span>Putts</span></div>
    </div>
    <h2>Where the strokes went</h2>
    <div class="card">${catBars(sum.cats, sum.rounds, avg && avg.cats)}
    ${avg ? '<p class="note" style="margin-top:8px">The thin marker on each bar is your average in other rounds (per the same number of holes). Beating it means you improved there.</p>' : '<p class="note" style="margin-top:8px">Play a few more rounds to compare each round with your average.</p>'}</div>
    <h2>Scorecard</h2>
    <div class="card scroll"><table><tr><th class="l">Hole</th>${holes.map(n => `<th>${n}</th>`).join('')}</tr>
      <tr><td class="l mute">Par</td>${holes.map(n => `<td class="mute">${(r.holes[n] && r.holes[n].par) || '-'}</td>`).join('')}</tr>
      <tr><td class="l">Score</td>${holes.map(cell).join('')}</tr>
      <tr><td class="l mute">Putts</td>${holes.map(n => `<td class="mute">${r.holes[n] && r.holes[n].done ? r.holes[n].putts.length : '-'}</td>`).join('')}</tr></table></div>
    ${ins.notes.length ? `<h2>What to work on</h2><div class="card">${ins.notes.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
    <h2>Hole by hole</h2>
    <div class="card"><ul style="margin:0;padding-left:18px;display:grid;gap:8px">${tips || '<li class="mute">No finished holes.</li>'}</ul></div>
    <div class="row" style="margin-top:16px"><button class="btn" id="rdEdit">Open on the map</button><button class="btn dan ghost" id="rdDel">Delete round</button></div>
  </div>`;
  $('#rdBack').onclick = () => show('home');
  $('#rdEdit').onclick = () => { r.finished = false; S.active = r.id; save(); curHole = r.lastHole || r.start; show('play'); };
  $('#rdDel').onclick = async () => { if (await ask('Delete this round? This cannot be undone.', 'Delete', true)) { S.rounds = S.rounds.filter(x => x.id !== r.id); if (S.active === r.id) S.active = null; save(); show('home'); } };
}

function catBars(cats, scale, ref) {
  const vals = Object.values(cats).map(v => Math.abs(v * scale)).concat(ref ? Object.values(ref).map(v => Math.abs(v * scale)) : []);
  const m = Math.max(1, ...vals);
  return `<div class="bars">${Object.entries(cats).map(([k, v0]) => {
    const v = v0 * scale, w = Math.abs(v) / m * 50;
    const refM = ref ? `<i style="left:calc(${50 + ref[k] * scale / m * 50}% - 1px);width:3px;background:var(--ink);opacity:.8"></i>` : '';
    return `<div class="bar"><span>${SG.CAT_NAMES[k]}</span><span class="tr"><i style="${v >= 0 ? `left:50%;width:${w}%;background:var(--pos)` : `left:${50 - w}%;width:${w}%;background:var(--neg)`}"></i><span class="mid"></span>${refM}</span><span class="v ${SG.cls(v)}">${SG.fmt(v)}</span></div>`;
  }).join('')}</div>`;
}

// ---------- stats ----------
let statN = 10;
function renderStats() {
  const done = S.rounds.filter(r => Object.values(r.holes).some(h => h.done)).sort((a, b) => (b.date + b.created).localeCompare(a.date + a.created));
  const use = statN ? done.slice(0, statN) : done;
  const data = SG.collect(use), sum = SG.summary(data);
  if (!data.holes.length) {
    $('#v-stats').innerHTML = `<div class="wrap"><h1>Stats</h1><div class="card empty">Finish a few holes and your strokes gained, miss patterns and practice plan show up here.</div></div>`;
    return;
  }
  const ins = SG.insights(data, sum), miss = SG.approachMisses(data), tee = SG.teePattern(data), pb = SG.puttBands(data);
  const worst = Object.entries(sum.cats).sort((a, b) => a[1] - b[1])[0];
  const trend = use.slice().reverse().map(r => { const d = SG.collect([r]); const s = SG.summary(d); return { r, v: s.total, cats: s.cats }; });
  $('#v-stats').innerHTML = `<div class="wrap">
    <h1>${worst[1] < 0 ? `${SG.CAT_NAMES[worst[0]]} costs you the most` : 'Stats'}</h1>
    <p class="mute">${worst[1] < 0 ? `${Math.abs(worst[1]).toFixed(1)} strokes per 18 holes vs tour, across ${sum.rounds.toFixed(1)} rounds of data.` : ''}</p>
    <div class="row" style="margin-bottom:12px"><span class="mute small">Using</span><div class="seg" id="stN">${[[5, 'Last 5'], [10, 'Last 10'], [20, 'Last 20'], [0, 'All']].map(([n, l]) => `<button data-n="${n}" class="${statN === n ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="kpis">
      <div class="kpi"><b>${toParStr(Math.round(sum.toPar * 10) / 10)}</b><span>Avg to par per 18</span></div>
      <div class="kpi"><b class="${SG.cls(sum.total)}">${SG.fmt(sum.total)}</b><span>Strokes gained per 18</span></div>
      <div class="kpi"><b>${sum.fir == null ? '-' : Math.round(sum.fir * 100) + '%'}</b><span>Fairways</span></div>
      <div class="kpi"><b>${sum.gir == null ? '-' : Math.round(sum.gir * 100) + '%'}</b><span>Greens in regulation</span></div>
      <div class="kpi"><b>${sum.putts.toFixed(1)}</b><span>Putts per 18</span></div>
      <div class="kpi"><b>${sum.upDown == null ? '-' : Math.round(sum.upDown * 100) + '%'}</b><span>Up and down (${sum.upDownN})</span></div>
    </div>
    <h2>Strokes gained per 18 holes</h2>
    <div class="card">${catBars(sum.cats, 1)}${data.holes.length < 36 ? `<p class="note" style="margin-top:8px">Based on only ${data.holes.length} holes${data.holes.length < 18 ? ' scaled up to 18' : ''}, so one bad shot swings these a lot. They settle down after two or three full rounds.</p>` : ''}</div>
    <h2>Practice plan</h2>
    ${ins.leaks.length ? ins.leaks.map((l, i) => `<div class="card leak"><span class="rk">${i + 1}</span><div><div class="row" style="justify-content:space-between"><b>${esc(l.title)}</b><span class="lose">${SG.fmt(l.lose)} / 18</span></div><p class="small mute">${esc(l.body)}</p><p>${esc(l.drill)}</p></div></div>`).join('') : '<div class="card mute">Not enough shots in any one area yet. Keep logging rounds.</div>'}
    ${ins.notes.length ? `<div class="card"><h3 style="margin-top:0">Course management</h3>${ins.notes.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
    <h2>Patterns</h2>
    <div class="charts">
      <div class="card chart"><h3 style="margin-top:0">Approach misses (40 y+)</h3>${missChart(miss)}</div>
      <div class="card chart"><h3 style="margin-top:0">Tee shot pattern</h3>${teeChart(tee)}</div>
    </div>
    <h2>Putting</h2>
    <div class="card"><div class="bars">${pb.map(b => `<div class="bar"><span>${b.name} <span class="mute small">(${b.n})</span></span><span class="tr"><i style="left:0;width:${(b.rate || 0) * 100}%;background:var(--pos)"></i><i style="left:calc(${b.tour * 100}% - 1px);width:3px;background:var(--ink)"></i></span><span class="v">${b.rate == null ? '-' : Math.round(b.rate * 100) + '%'}</span></div>`).join('')}</div>
      <p class="note" style="margin-top:8px">Make rate by distance. The thin marker is the typical tour make rate.</p></div>
    <h2>Trend</h2>
    <div class="card">${trendChart(trend)}<p class="note">Total strokes gained per round, oldest to newest.</p></div>
    <p class="note">Baseline: approximate PGA Tour averages (after Mark Broadie's strokes gained tables). Per 18 means totals scaled to 18 holes.</p>
  </div>`;
  $('#stN').onclick = e => { const b = e.target.closest('button'); if (b) { statN = +b.dataset.n; renderStats(); } };
}

function missChart(m) {
  if (m.length < 3) return '<p class="mute small">Log a few approach shots to see where they finish relative to the pin.</p>';
  const S2 = 300, c = S2 / 2, sc = c / 40, cl = v => Math.max(-40, Math.min(40, v));
  const short = Math.round(m.filter(x => x.long < -3).length / m.length * 100), long = Math.round(m.filter(x => x.long > 3).length / m.length * 100);
  const left = Math.round(m.filter(x => x.lat < -3).length / m.length * 100), right = Math.round(m.filter(x => x.lat > 3).length / m.length * 100);
  const prox = SG.mean(m.map(x => x.prox)), tour = SG.mean(m.map(x => SG.tourProx(x.yd)));
  return `<svg viewBox="0 0 ${S2} ${S2}" role="img" aria-label="Approach miss scatter">
    ${[10, 20, 30].map(r => `<circle cx="${c}" cy="${c}" r="${r * sc}" stroke="#2b3d31" fill="none"/>`).join('')}
    <path d="M${c} 0V${S2}M0 ${c}H${S2}" stroke="#2b3d31"/>
    <text x="${c + 4}" y="14">Long ${long}%</text><text x="${c + 4}" y="${S2 - 6}">Short ${short}%</text><text x="4" y="${c - 6}">Left ${left}%</text><text x="${S2 - 4}" y="${c - 6}" text-anchor="end">Right ${right}%</text>
    <text x="${c + 10 * sc + 2}" y="${c + 12}">10 y</text>
    ${m.map(x => `<circle cx="${c + cl(x.lat) * sc}" cy="${c - cl(x.long) * sc}" r="4.5" fill="${x.onGreen ? '#4ade80' : '#ff6b5b'}" fill-opacity=".85" stroke="#0e1712"/>`).join('')}
    <path d="M${c} ${c - 8}l6 0-6 -3z" fill="#ffd23f" stroke="none"/><path d="M${c} ${c}V${c - 10}" stroke="#ffd23f"/>
  </svg><p class="small">Average ${Math.round(prox)} ft from the pin (tour from the same spots: about ${Math.round(tour)} ft). Green dots found the green.</p>`;
}

function teeChart(t) {
  if (t.length < 3) return '<p class="mute small">Log a few tee shots on par 4s and 5s to see your pattern.</p>';
  const W = 300, H = 300, maxA = Math.max(...t.map(x => x.along)) + 20, minA = Math.max(0, Math.min(...t.map(x => x.along)) - 30);
  const sx = W / 100, sy = H / (maxA - minA), cl = v => Math.max(-50, Math.min(50, v));
  const X = v => W / 2 + cl(v) * sx, Y = v => H - (v - minA) * sy;
  const mL = SG.mean(t.map(x => x.lat)), sL = SG.sd(t.map(x => x.lat)), mA = SG.mean(t.map(x => x.along));
  const fw = Math.round(t.filter(x => x.fairway).length / t.length * 100);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tee shot pattern">
    <rect x="${X(-15)}" y="0" width="${30 * sx}" height="${H}" fill="#4ade80" fill-opacity=".08" stroke="none"/>
    <path d="M${W / 2} 0V${H}" stroke="#2b3d31"/>
    <ellipse cx="${X(mL)}" cy="${Y(mA)}" rx="${1.79 * sL * sx}" ry="${1.79 * Math.max(SG.sd(t.map(x => x.along)), 4) * sy}" fill="#ffd23f" fill-opacity=".12" stroke="#ffd23f" stroke-dasharray="4 4"/>
    ${t.map(x => `<circle cx="${X(x.lat)}" cy="${Y(x.along)}" r="4.5" fill="${x.fairway ? '#4ade80' : '#ff6b5b'}" fill-opacity=".85" stroke="#0e1712"/>`).join('')}
    <text x="4" y="14">${Math.round(maxA)} y</text><text x="4" y="${H - 6}">${Math.round(minA)} y</text><text x="${X(-15) + 3}" y="${H / 2}">30 y wide</text>
  </svg><p class="small">Average ${Math.round(mA)} y, ${Math.abs(mL) < 2 ? 'centered' : Math.round(Math.abs(mL)) + ' y ' + (mL < 0 ? 'left' : 'right')} of your aim line, 80% of shots within a ${Math.round(sL * 3.6)} y wide band. ${fw}% fairways.</p>`;
}

function trendChart(tr) {
  if (tr.length < 2) return '<p class="mute small">Your round-by-round trend appears after two rounds.</p>';
  const m = Math.max(1, ...tr.map(x => Math.abs(x.v)));
  return `<div class="trend">${tr.map(x => { const h = Math.abs(x.v) / m * 50; return `<div class="c" title="${esc(x.r.courseName)} ${x.r.date}: ${SG.fmt(x.v)}"><i style="${x.v >= 0 ? `bottom:50%;height:${h}%;background:var(--pos)` : `top:50%;height:${h}%;background:var(--neg)`}"></i></div>`; }).join('')}</div>`;
}

// ---------- boot ----------
show(S.active && R() && !R().finished ? 'home' : 'home');
}

// Course data from OpenStreetMap (free): search with Nominatim, geometry with the Overpass API.
const Course = (() => {
  const OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];

  // Ask the main server first; if it is slow or fails, also ask the next mirror. First good answer wins.
  function overpass(q, hedgeMs = 3000) {
    return new Promise((resolve, reject) => {
      let done = false, next = 0, running = 0, lastErr = null;
      const ctrls = [], timers = [];
      const start = () => {
        if (done || next >= OVERPASS.length) return;
        const u = OVERPASS[next++], ac = new AbortController();
        ctrls.push(ac); running++;
        timers.push(setTimeout(start, hedgeMs));
        fetch(u, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac.signal })
          .then(r => { if (!r.ok) throw new Error('Course server answered ' + r.status); return r.json(); })
          .then(j => {
            if (done) return;
            done = true; timers.forEach(clearTimeout); ctrls.forEach(c => c !== ac && c.abort()); resolve(j);
          })
          .catch(e => {
            running--;
            if (done) return;
            if (e.name !== 'AbortError') lastErr = e;
            if (next < OVERPASS.length) start();
            else if (running === 0) reject(lastErr || new Error('Course server unreachable'));
          });
      };
      start();
    });
  }

  async function search(q) {
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&q=' + encodeURIComponent(q);
    const r = await fetch(url);
    if (!r.ok) throw new Error('Search answered ' + r.status);
    let res = await r.json();
    const isGolf = x => x.type === 'golf_course' || /golf/i.test(x.display_name);
    if (!res.some(isGolf) && !/golf/i.test(q)) {
      const r2 = await fetch(url.replace(encodeURIComponent(q), encodeURIComponent(q + ' golf course')));
      if (r2.ok) res = (await r2.json()).concat(res);
    }
    const rank = x => (x.type === 'golf_course' ? 2 : 0) + (isGolf(x) ? 1 : 0);
    const seen = new Set();
    return res.filter(x => !seen.has(x.osm_type + x.osm_id) && seen.add(x.osm_type + x.osm_id)).sort((a, b) => rank(b) - rank(a)).map(x => ({
      name: x.name || x.display_name.split(',')[0],
      sub: x.display_name, lat: +x.lat, lon: +x.lon,
      osmType: x.osm_type, osmId: x.osm_id, golf: x.type === 'golf_course'
    }));
  }

  // Courses near a point. Two sources run at once (Nominatim is usually fastest, Overpass is the most complete)
  // and onUpdate gets the merged list each time one answers. Results are cached for a week per area.
  async function nearby(lat, lon, onUpdate, radius = 25000) {
    const key = 'fairwaylab.near.' + lat.toFixed(2) + ',' + lon.toFixed(2);
    const merged = new Map();
    const push = items => {
      items.forEach(x => { const k = x.osmType + x.osmId; if (!merged.has(k)) merged.set(k, x); });
      const list = [...merged.values()].sort((a, b) => a.dist - b.dist).slice(0, 30);
      if (list.length) onUpdate(list);
      return list;
    };
    try { const c = JSON.parse(localStorage.getItem(key)); if (c && Date.now() - c.t < 7 * 864e5) push(c.items); } catch (e) { /* no cache */ }
    const here = [lon, lat], errs = [];
    const d = 0.3;
    const nom = fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&bounded=1&q=golf+course&viewbox=${lon - d},${lat + d},${lon + d},${lat - d}`)
      .then(r => { if (!r.ok) throw new Error('Search answered ' + r.status); return r.json(); })
      .then(res => push(res.filter(x => x.type === 'golf_course' && (x.osm_type === 'way' || x.osm_type === 'relation')).map(x => ({
        name: x.name || x.display_name.split(',')[0], sub: x.display_name, lat: +x.lat, lon: +x.lon,
        osmType: x.osm_type, osmId: x.osm_id, golf: true, dist: Geo.meters(here, [+x.lon, +x.lat])
      })))).catch(e => errs.push(e));
    const q = `[out:json][timeout:20];nwr["leisure"="golf_course"](around:${radius},${lat},${lon});out center tags qt;`;
    const ovp = overpass(q).then(res => push(res.elements.filter(e => e.type !== 'node').map(e => {
      const c = e.center || { lat: e.lat, lon: e.lon };
      return { name: (e.tags && e.tags.name) || 'Unnamed golf course', lat: c.lat, lon: c.lon, osmType: e.type, osmId: e.id, golf: true, dist: Geo.meters(here, [c.lon, c.lat]) };
    }))).catch(e => errs.push(e));
    await Promise.all([nom, ovp]);
    const list = [...merged.values()].sort((a, b) => a.dist - b.dist).slice(0, 30);
    if (list.length) { try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), items: list })); } catch (e) { /* storage full */ } }
    else if (errs.length === 2) throw errs[0];
    return list;
  }

  const P = g => [+g.lon.toFixed(6), +g.lat.toFixed(6)];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const closed = r => r.length > 3 && same(r[0], r[r.length - 1]);

  function joinRings(ways) {
    const rings = [], pool = ways.map(w => w.slice());
    while (pool.length) {
      let cur = pool.shift(), grown = true;
      while (grown && !closed(cur)) {
        grown = false;
        for (let i = 0; i < pool.length; i++) {
          const w = pool[i], end = cur[cur.length - 1];
          if (same(w[0], end)) cur = cur.concat(w.slice(1));
          else if (same(w[w.length - 1], end)) cur = cur.concat(w.slice().reverse().slice(1));
          else continue;
          pool.splice(i, 1); grown = true; break;
        }
      }
      if (cur.length > 3) rings.push(cur);
    }
    return rings;
  }
  function ringsOf(el) {
    if (el.type === 'way' && el.geometry) return [el.geometry.map(P)];
    if (el.type === 'relation' && el.members) return joinRings(el.members.filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => m.geometry.map(P)));
    return [];
  }

  async function load(sel) {
    // Big lake relations can be huge, so only water ways are fetched. "qt" skips server-side sorting (faster).
    const parts = `(way["golf"](area.a);relation["golf"](area.a);way["natural"="water"](area.a);way["leisure"="golf_course"](area.a);relation["leisure"="golf_course"](area.a););out geom qt;`;
    let data = null;
    if (sel.osmType === 'way' || sel.osmType === 'relation') {
      const areaId = (sel.osmType === 'way' ? 2400000000 : 3600000000) + Number(sel.osmId);
      try { data = await overpass(`[out:json][timeout:40];area(${areaId})->.a;${parts}`); } catch (e) { data = null; }
      if (data && !data.elements.some(e => e.tags && e.tags.golf === 'hole')) data = null;
    }
    if (!data) {
      const a = `(around:1600,${sel.lat},${sel.lon})`;
      data = await overpass(`[out:json][timeout:40];(way["golf"]${a};relation["golf"]${a};way["natural"="water"]${a};way["leisure"="golf_course"]${a};relation["leisure"="golf_course"]${a};);out geom qt;`);
    }
    return parse(data, sel);
  }

  function parse(data, sel) {
    const feats = { green: [], fairway: [], bunker: [], tee: [], water: [] };
    const raw = [], courses = [];
    for (const el of data.elements || []) {
      const t = el.tags || {};
      if (t.leisure === 'golf_course') { courses.push({ name: t.name, rings: ringsOf(el), id: el.id, type: el.type }); continue; }
      if (t.golf === 'hole' && el.type === 'way' && el.geometry && el.geometry.length >= 2) {
        raw.push({ ref: parseInt(t.ref, 10), par: parseInt(t.par, 10) || null, hcp: parseInt(t.handicap, 10) || null, line: el.geometry.map(P) });
        continue;
      }
      const k = t.golf === 'green' ? 'green' : t.golf === 'fairway' ? 'fairway' : t.golf === 'bunker' || t.golf === 'sand' ? 'bunker' : t.golf === 'tee' ? 'tee'
        : (t.golf === 'water_hazard' || t.golf === 'lateral_water_hazard' || t.natural === 'water') ? 'water' : null;
      if (k) ringsOf(el).forEach(r => { if (r.length > 3) feats[k].push(r); });
    }
    // Choose the course polygon that matches the selection, and keep holes inside it.
    const pt = [sel.lon, sel.lat];
    let course = courses.find(c => sel.osmId && c.id === Number(sel.osmId)) || courses.find(c => c.rings.some(r => Geo.inRing(pt, r)));
    if (!course && courses.length) course = courses.slice().sort((a, b) => Geo.meters(pt, Geo.centroid(a.rings[0] || [pt])) - Geo.meters(pt, Geo.centroid(b.rings[0] || [pt])))[0];
    let holesRaw = raw;
    if (course && course.rings.length) {
      const inside = p => course.rings.some(r => Geo.inRing(p, r));
      const f = raw.filter(h => inside(h.line[0]) || inside(h.line[h.line.length - 1]));
      if (f.length) holesRaw = f;
    }
    // Orient each hole tee -> green.
    holesRaw.forEach(h => {
      const s = h.line[0], e = h.line[h.line.length - 1];
      const gS = feats.green.some(r => Geo.inRing(s, r)), gE = feats.green.some(r => Geo.inRing(e, r));
      if (gS && !gE) h.line.reverse();
    });
    // One line per hole number.
    const byN = {};
    holesRaw.filter(h => h.ref > 0 && h.ref <= 36).forEach(h => { if (!byN[h.ref]) byN[h.ref] = h; });
    const nums = Object.keys(byN).map(Number);
    const maxN = Math.max(0, ...nums);
    const count = maxN > 18 ? maxN : (nums.length === 9 && maxN === 9 ? 9 : 18);
    const holes = [];
    for (let n = 1; n <= count; n++) {
      const h = byN[n];
      holes.push(h ? { n, par: h.par || guessPar(Geo.lineLen(h.line)), parGuessed: !h.par, hcp: h.hcp, line: h.line } : { n, par: null, line: null });
    }
    // Trim stored polygons to the area around the holes to keep storage small.
    const allPts = holes.filter(h => h.line).flatMap(h => h.line);
    if (allPts.length) {
      const lo = [Math.min(...allPts.map(p => p[0])) - .004, Math.min(...allPts.map(p => p[1])) - .003];
      const hi = [Math.max(...allPts.map(p => p[0])) + .004, Math.max(...allPts.map(p => p[1])) + .003];
      Object.keys(feats).forEach(k => {
        feats[k] = feats[k].filter(r => { const c = r[0]; return c[0] > lo[0] && c[0] < hi[0] && c[1] > lo[1] && c[1] < hi[1]; });
      });
    }
    const name = (course && course.name) || sel.name || 'Golf course';
    const center = allPts.length ? Geo.centroid(allPts.concat([allPts[0]])) : pt;
    return {
      id: sel.osmType && sel.osmId ? `osm-${sel.osmType}-${sel.osmId}` : (course ? `osm-${course.type}-${course.id}` : 'c' + Date.now()),
      name, center, holes, feats, src: 'osm', mapped: nums.length, created: Date.now()
    };
  }

  const guessPar = yd => yd < 250 ? 3 : yd < 480 ? 4 : 5;

  function blank(name, center) {
    const holes = [];
    for (let n = 1; n <= 18; n++) holes.push({ n, par: null, line: null });
    return { id: 'c' + Date.now(), name, center, holes, feats: { green: [], fairway: [], bunker: [], tee: [], water: [] }, src: 'manual', mapped: 0, created: Date.now() };
  }

  // Lie under a point, from mapped course polygons.
  function lieAt(c, p) {
    const f = c.feats || {};
    const hit = k => (f[k] || []).some(r => Geo.inRing(p, r));
    if (hit('green')) return 'green';
    if (hit('bunker')) return 'sand';
    if (hit('water')) return 'water';
    if (hit('fairway') || hit('tee')) return 'fairway';
    return (f.fairway || []).length ? 'rough' : null;
  }

  function defaultPin(c, line) {
    const end = line[line.length - 1];
    const g = (c.feats.green || []).find(r => Geo.inRing(end, r));
    return Geo.round6(g ? Geo.centroid(g) : end);
  }

  return { search, nearby, load, parse, blank, lieAt, defaultPin, guessPar };
})();

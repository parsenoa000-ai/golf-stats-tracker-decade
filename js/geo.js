// Geometry helpers. Points are [lng, lat]. Distances in yards unless named otherwise.
const Geo = (() => {
  const R = 6371008.8, YD = 1.0936133;
  const rad = d => d * Math.PI / 180;

  function meters(a, b) {
    const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0]);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  const yds = (a, b) => meters(a, b) * YD;

  function azimuth(a, b) {
    const y = Math.sin(rad(b[0] - a[0])) * Math.cos(rad(b[1]));
    const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[0] - a[0]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  // Flat east/north offsets in yards around origin o (fine at golf-hole scale).
  const kx = o => Math.cos(rad(o[1])) * 111319.5 * YD, ky = 110574 * YD;
  const enu = (o, p) => [(p[0] - o[0]) * kx(o), (p[1] - o[1]) * ky];
  const fromEnu = (o, v) => [o[0] + v[0] / kx(o), o[1] + v[1] / ky];

  function inRing(p, ring) {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function lineLen(l) { let s = 0; for (let i = 1; i < l.length; i++) s += yds(l[i - 1], l[i]); return s; }
  function centroid(r) {
    // area-weighted polygon centroid, falls back to vertex mean
    const o = r[0]; let A = 0, cx = 0, cy = 0;
    for (let i = 0; i < r.length - 1; i++) {
      const [x0, y0] = enu(o, r[i]), [x1, y1] = enu(o, r[i + 1]);
      const f = x0 * y1 - x1 * y0; A += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
    }
    if (Math.abs(A) < 1e-6) { let x = 0, y = 0; r.forEach(p => { x += p[0]; y += p[1]; }); return [x / r.length, y / r.length]; }
    return fromEnu(o, [cx / (3 * A), cy / (3 * A)]);
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  // Offset of end point E from target P, for a shot hit from S toward P.
  // long > 0 means past the target, lat > 0 means right of the target line.
  function offsets(S, E, P) {
    const t = enu(S, P), e = enu(S, E), L = Math.hypot(t[0], t[1]) || 1;
    const u = [t[0] / L, t[1] / L], v = [e[0] - t[0], e[1] - t[1]];
    return { long: v[0] * u[0] + v[1] * u[1], lat: v[0] * u[1] - v[1] * u[0] };
  }
  // Distance along and lateral offset of E from the line S -> A (tee shots).
  function alongLine(S, E, A) {
    const t = enu(S, A), e = enu(S, E), L = Math.hypot(t[0], t[1]) || 1;
    const u = [t[0] / L, t[1] / L];
    return { along: e[0] * u[0] + e[1] * u[1], lat: e[0] * u[1] - e[1] * u[0] };
  }
  const round6 = p => [+p[0].toFixed(6), +p[1].toFixed(6)];

  // Distances (yards) from o, along the direction o -> t, where that line crosses the ring's edges.
  // Used for front and back of the green on the line to the pin.
  function rayHits(o, t, ring) {
    const d = enu(o, t), L = Math.hypot(d[0], d[1]) || 1, u = [d[0] / L, d[1] / L], hits = [];
    for (let i = 0; i < ring.length - 1; i++) {
      const a = enu(o, ring[i]), b = enu(o, ring[i + 1]), e = [b[0] - a[0], b[1] - a[1]];
      const den = u[0] * e[1] - u[1] * e[0];
      if (Math.abs(den) < 1e-9) continue;
      const tt = (a[0] * e[1] - a[1] * e[0]) / den, s = (a[0] * u[1] - a[1] * u[0]) / den;
      if (tt >= 0 && s >= 0 && s <= 1) hits.push(tt);
    }
    return hits.sort((x, y) => x - y);
  }
  // Point at a distance (yards) from o toward t, turned by deg degrees (clockwise positive).
  function toward(o, t, yd, deg = 0) {
    const d = enu(o, t), a = Math.atan2(d[0], d[1]) + deg * Math.PI / 180;
    return fromEnu(o, [Math.sin(a) * yd, Math.cos(a) * yd]);
  }

  return { meters, yds, azimuth, enu, fromEnu, inRing, lineLen, centroid, mid, offsets, alongLine, round6, rayHits, toward };
})();

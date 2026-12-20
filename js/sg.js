// Strokes gained engine, hole analysis, tips and stats.
// Baseline: approximate PGA Tour expected strokes to hole out (after Mark Broadie's published tables).
const SG = (() => {
  const BL = {
    tee: [[100, 2.92], [120, 2.99], [140, 2.97], [160, 2.99], [180, 3.05], [200, 3.12], [220, 3.17], [240, 3.25], [260, 3.45], [280, 3.65], [300, 3.71], [320, 3.79], [340, 3.86], [360, 3.92], [380, 3.96], [400, 3.99], [420, 4.02], [440, 4.08], [460, 4.17], [480, 4.28], [500, 4.41], [520, 4.54], [540, 4.65], [560, 4.74], [580, 4.79], [600, 4.82], [650, 4.95]],
    fairway: [[1, 1.9], [5, 2.1], [10, 2.18], [20, 2.4], [30, 2.52], [40, 2.6], [50, 2.66], [60, 2.7], [70, 2.72], [80, 2.75], [90, 2.77], [100, 2.8], [120, 2.85], [140, 2.91], [160, 2.98], [180, 3.08], [200, 3.19], [220, 3.32], [240, 3.45], [260, 3.58], [280, 3.69], [300, 3.78], [320, 3.84], [340, 3.88], [360, 3.95], [380, 4.03], [400, 4.11], [420, 4.15], [440, 4.21], [460, 4.29], [480, 4.4], [500, 4.53], [550, 4.75], [600, 4.9]],
    rough: [[1, 2.0], [5, 2.18], [10, 2.34], [20, 2.59], [30, 2.7], [40, 2.78], [50, 2.87], [60, 2.91], [80, 2.96], [100, 3.02], [120, 3.08], [140, 3.15], [160, 3.23], [180, 3.31], [200, 3.42], [220, 3.53], [240, 3.64], [260, 3.74], [280, 3.83], [300, 3.9], [350, 4.08], [400, 4.25], [450, 4.42], [500, 4.65], [600, 5.0]],
    sand: [[1, 2.2], [5, 2.3], [10, 2.43], [20, 2.53], [30, 2.66], [40, 2.82], [50, 2.99], [60, 3.15], [80, 3.24], [100, 3.23], [120, 3.21], [140, 3.22], [160, 3.28], [180, 3.4], [200, 3.55], [220, 3.7], [240, 3.84], [260, 3.93], [300, 4.04], [400, 4.5], [600, 5.2]],
    recovery: [[1, 2.6], [10, 2.8], [50, 3.3], [100, 3.8], [120, 3.78], [140, 3.8], [160, 3.81], [180, 3.82], [200, 3.87], [220, 3.92], [240, 3.97], [260, 4.03], [280, 4.1], [300, 4.2], [400, 4.5], [600, 5.2]],
    green: [[0.5, 1.0], [1, 1.001], [2, 1.009], [3, 1.04], [4, 1.13], [5, 1.23], [6, 1.34], [7, 1.42], [8, 1.5], [9, 1.56], [10, 1.61], [12, 1.68], [15, 1.78], [20, 1.87], [25, 1.93], [30, 1.98], [40, 2.06], [50, 2.14], [60, 2.21], [75, 2.31], [90, 2.4], [120, 2.55]]
  };
  // Typical tour proximity to the hole (feet) by approach distance (yards).
  const PROX = [[25, 8], [50, 13], [75, 16], [100, 18], [125, 21], [150, 26], [175, 31], [200, 36], [225, 43], [250, 52], [300, 70]];
  // Typical tour one-putt make rate by distance (feet).
  const MAKE = [[2, .99], [3, .96], [4, .88], [5, .77], [6, .66], [8, .5], [10, .4], [15, .23], [20, .15], [30, .07], [50, .03]];

  function interp(t, x) {
    if (x <= t[0][0]) return t[0][1];
    for (let i = 1; i < t.length; i++) if (x <= t[i][0]) {
      const [x0, y0] = t[i - 1], [x1, y1] = t[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    const [xa, ya] = t[t.length - 2], [xb, yb] = t[t.length - 1];
    return yb + (yb - ya) * (x - xb) / (xb - xa);
  }
  function expected(lie, yd) {
    if (lie === 'tee') return yd < 100 ? interp(BL.fairway, yd) : interp(BL.tee, yd);
    return interp(BL[lie] || BL.rough, yd);
  }
  const expPutt = ft => interp(BL.green, ft);
  const tourProx = yd => interp(PROX, yd);
  const tourMake = ft => Math.max(0, Math.min(1, interp(MAKE, ft)));

  const LIES = { tee: 'Tee', fairway: 'Fairway', rough: 'Rough', sand: 'Sand', recovery: 'Recovery' };
  const CAT_NAMES = { OTT: 'Off the tee', APP: 'Approach', ARG: 'Around green', PUTT: 'Putting' };

  // Turn one hole into a sequence of strokes with expected values and strokes gained.
  // hole: { par, pin, shots:[{start,lie,club,pen}], green, putts:[ft], done }
  function analyze(h) {
    const seq = [];
    if (!h || !h.pin) return { seq, strokes: 0, pens: 0 };
    h.shots.forEach((s, i) => {
      const lie = i === 0 ? 'tee' : (s.lie || 'rough');
      const yd = Geo.yds(s.start, h.pin);
      const cat = lie === 'tee' && (h.par || 4) >= 4 ? 'OTT' : (yd <= 30 && lie !== 'tee' ? 'ARG' : 'APP');
      seq.push({ t: 'shot', i, lie, yd, E: expected(lie, yd), pen: s.pen || 0, club: s.club || '', start: s.start, cat });
    });
    (h.putts || []).forEach((f, i) => {
      const ft = parseFloat(f);
      const ok = isFinite(ft) && ft > 0;
      seq.push({ t: 'putt', i, lie: 'green', ft: ok ? ft : null, yd: ok ? ft / 3 : null, E: ok ? expPutt(ft) : null, pen: 0, cat: 'PUTT' });
    });
    for (let k = 0; k < seq.length; k++) {
      const a = seq[k], b = seq[k + 1];
      const nextE = b ? b.E : (h.done ? 0 : null);
      a.sg = a.E != null && nextE != null ? a.E - nextE - 1 - a.pen : null;
      a.next = b || null;
      if (a.t === 'shot') a.end = b ? (b.t === 'shot' ? b.start : h.green) : (h.done ? h.pin : null);
      a.holed = !b && !!h.done;
    }
    const pens = seq.reduce((s, x) => s + x.pen, 0);
    return { seq, strokes: seq.length + pens, pens };
  }

  function catTotals(seq) {
    const o = { OTT: 0, APP: 0, ARG: 0, PUTT: 0 };
    seq.forEach(s => { if (s.sg != null) o[s.cat] += s.sg; });
    return o;
  }

  function scoreName(d) {
    return d <= -3 ? 'Albatross' : d === -2 ? 'Eagle' : d === -1 ? 'Birdie' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : d === 3 ? 'Triple bogey' : `+${d}`;
  }

  const fmt = v => v == null || isNaN(v) ? '' : (v >= 0 ? '+' : '') + v.toFixed(2);
  const cls = v => v == null ? '' : v >= 0.05 ? 'pos' : v <= -0.05 ? 'neg' : '';

  function describe(s) {
    if (s.t === 'putt') return `${Math.round(s.ft)} ft putt`;
    const what = s.cat === 'OTT' ? 'Tee shot' : s.cat === 'ARG' ? (s.lie === 'sand' ? 'Bunker shot' : 'Short game shot') : 'Approach';
    return `${what} from ${Math.round(s.yd)} y${s.i > 0 ? ' (' + LIES[s.lie].toLowerCase() + ')' : ''}`;
  }

  // One coaching line for a hole: explain the costliest shot, or praise the best one.
  function holeTip(h, a) {
    const graded = a.seq.filter(s => s.sg != null);
    if (!graded.length) return '';
    const worst = graded.reduce((m, s) => s.sg < m.sg ? s : m);
    if (worst.sg > -0.25) {
      const best = graded.reduce((m, s) => s.sg > m.sg ? s : m);
      return best.sg >= 0.2 ? `Best shot: ${describe(best).toLowerCase()} gained ${fmt(best.sg)}. Solid hole, keep doing that.` : 'No big mistakes on this hole. Pars come from avoiding the big number.';
    }
    const lost = `lost ${Math.abs(worst.sg).toFixed(2)}`;
    const nx = worst.next;
    if (worst.cat === 'OTT') {
      if (worst.pen) return `Tee shot ${lost} with a penalty. Pick a club and target that keeps your whole miss pattern away from that trouble, even if it leaves a longer approach.`;
      if (nx && nx.t === 'shot' && nx.lie !== 'fairway') return `Tee shot ${lost} by finding the ${LIES[nx.lie].toLowerCase()}. Check your miss side on the Stats tab and aim so your usual miss still finds short grass.`;
      return `Tee shot ${lost}: in play but short of where it should be. Distance off the tee matters as much as accuracy.`;
    }
    if (worst.cat === 'APP') {
      if (worst.pen) return `Approach from ${Math.round(worst.yd)} y ${lost} with a penalty. When water or OB guards the pin, aim at the safe side of the green.`;
      if (worst.end) {
        const o = Geo.offsets(worst.start, worst.end, h.pin);
        const dir = Math.abs(o.long) > Math.abs(o.lat) ? (o.long < 0 ? 'short' : 'long') : (o.lat < 0 ? 'left' : 'right');
        if (nx && nx.t === 'putt') return `Approach from ${Math.round(worst.yd)} y finished ${Math.round(nx.ft)} ft away, ${dir} (tour average from there is about ${Math.round(tourProx(worst.yd))} ft).`;
        if (dir === 'short') return `Approach from ${Math.round(worst.yd)} y came up short and ${lost}. Most amateurs miss short: take one more club and swing smoother.`;
        return `Approach from ${Math.round(worst.yd)} y missed ${dir} and ${lost}. From this range aim at the middle of the green, not the flag.`;
      }
      return `Approach from ${Math.round(worst.yd)} y ${lost}.`;
    }
    if (worst.cat === 'ARG') {
      if (nx && nx.t === 'putt') return `${worst.lie === 'sand' ? 'Bunker shot' : 'Short game shot'} from ${Math.round(worst.yd)} y left ${Math.round(nx.ft)} ft. First goal around the green: get it inside 6 ft every time.`;
      return `${worst.lie === 'sand' ? 'Bunker shot' : 'Chip'} from ${Math.round(worst.yd)} y ${lost} by not reaching the green. Use more loft-forgiving shots: a putt or bump-and-run when the lie allows.`;
    }
    if (worst.cat === 'PUTT') {
      const n = (h.putts || []).length;
      if (n >= 3) return `${n}-putt from ${Math.round(h.putts[0])} ft. On long putts focus only on speed: a 3 ft circle around the hole is the target.`;
      if (worst.ft <= 6) return `Missed from ${Math.round(worst.ft)} ft (tour players make about ${Math.round(tourMake(worst.ft) * 100)}%). Short putts are all start line: practice a gate drill.`;
      return `Putt from ${Math.round(worst.ft)} ft ${lost}.`;
    }
    return '';
  }

  // ---------- Multi-round stats ----------
  const BUCKETS = [
    { k: 'ott', name: 'Off the tee', f: s => s.cat === 'OTT' },
    { k: 'app0', name: 'Approach inside 100 y', f: s => s.cat === 'APP' && s.yd < 100 },
    { k: 'app1', name: 'Approach 100-150 y', f: s => s.cat === 'APP' && s.yd >= 100 && s.yd < 150 },
    { k: 'app2', name: 'Approach 150-200 y', f: s => s.cat === 'APP' && s.yd >= 150 && s.yd < 200 },
    { k: 'app3', name: 'Approach 200 y+', f: s => s.cat === 'APP' && s.yd >= 200 },
    { k: 'argS', name: 'Greenside bunkers', f: s => s.cat === 'ARG' && s.lie === 'sand' },
    { k: 'arg', name: 'Chips and pitches', f: s => s.cat === 'ARG' && s.lie !== 'sand' },
    { k: 'p0', name: 'Putts inside 6 ft', f: s => s.cat === 'PUTT' && s.ft <= 6 },
    { k: 'p1', name: 'Putts 6-20 ft', f: s => s.cat === 'PUTT' && s.ft > 6 && s.ft <= 20 },
    { k: 'p2', name: 'Lag putts over 20 ft', f: s => s.cat === 'PUTT' && s.ft > 20 }
  ];
  const DRILLS = {
    ott: 'Fairway-width drill: pick two targets 30 yards apart on the range and count how many drives finish between them. Play the tee club and aim line that keeps the most balls in play, not the longest one.',
    app0: 'Wedge matrix: hit 3 wedges with 3 swing lengths (half, three-quarter, full) and write down each carry. Then play random targets from 40-100 y and score how many finish inside 15 ft.',
    app1: 'Random-target practice: never hit the same club twice in a row between 100 and 150 y. Track proximity; inside 25 ft is a good shot from here.',
    app2: 'Mid-iron strategy: aim at the center of the green from 150+ and accept 30 ft putts. Practice by hitting to a 30-yard-wide target and counting greens.',
    app3: 'Long approaches: play to the fat side of the green or lay up to your best wedge number. Practice hybrids and long irons to a wide target and track how often you avoid the big miss.',
    argS: 'Bunker line drill: draw a line in the sand, hit 30 shots trying to enter exactly at the line, then hit to a target 10-15 y away. Goal: out every time, inside 10 ft half the time.',
    arg: 'Up-and-down game: drop 9 balls on different lies inside 30 y and play each one out. Track saves; aim to get every chip inside 6 ft.',
    p0: 'Circle drill: 4 balls at 3, 4 and 5 ft around the hole. Make all 12 in a row before you leave, start over if you miss.',
    p1: 'Gate drill for start line: two tees just wider than the ball 1 ft in front, then 20 putts from 8-15 ft. Count makes and how many burn the edges.',
    p2: 'Lag ladder: putt from 30, 40 and 50 ft to a 3 ft circle. Goal 8 of 10 inside the circle. Speed first, line second.'
  };

  function collect(rounds) {
    const shots = [], holes = [];
    rounds.forEach(r => {
      Object.entries(r.holes || {}).forEach(([n, h]) => {
        if (!h.done || !h.pin) return;
        const a = analyze(h);
        holes.push({ r, n: +n, h, a });
        a.seq.forEach(s => shots.push(Object.assign({}, s, { h, r })));
      });
    });
    return { shots, holes, per18: Math.max(holes.length / 18, 1e-9) };
  }

  function summary(data) {
    const { shots, holes, per18 } = data;
    const sum = f => shots.filter(f).reduce((t, s) => t + (s.sg || 0), 0);
    const cats = {}; ['OTT', 'APP', 'ARG', 'PUTT'].forEach(c => cats[c] = sum(s => s.cat === c) / per18);
    const total = Object.values(cats).reduce((a, b) => a + b, 0);
    const toPar = holes.reduce((t, x) => t + x.a.strokes - x.h.par, 0) / per18;
    const putts = holes.reduce((t, x) => t + (x.h.putts || []).length, 0) / per18;
    const ott = shots.filter(s => s.cat === 'OTT' && s.next);
    const fir = ott.length ? ott.filter(s => !s.pen && ((s.next.t === 'shot' && s.next.lie === 'fairway') || s.next.t === 'putt')).length / ott.length : null;
    const gir = holes.length ? holes.filter(x => isGIR(x)).length / holes.length : null;
    const pens = holes.reduce((t, x) => t + x.a.pens, 0) / per18;
    const threePutts = holes.filter(x => (x.h.putts || []).length >= 3).length / per18;
    const argHoles = holes.filter(x => x.a.seq.some(s => s.cat === 'ARG'));
    const saves = argHoles.filter(x => {
      const i = x.a.seq.findIndex(s => s.cat === 'ARG');
      return x.a.seq.length - i <= 2 && !x.a.seq.slice(i).some(s => s.pen);
    }).length;
    const buckets = BUCKETS.map(b => {
      const list = shots.filter(s => s.sg != null && b.f(s));
      const t = list.reduce((a, s) => a + s.sg, 0);
      return Object.assign({}, b, { n: list.length, total: t, perRound: t / per18, perShot: list.length ? t / list.length : 0 });
    });
    return { cats, total, toPar, putts, fir, gir, pens, threePutts, upDown: argHoles.length ? saves / argHoles.length : null, upDownN: argHoles.length, buckets, rounds: holes.length / 18 };
  }

  function isGIR(x) {
    const h = x.h; let strokes = 0;
    for (const s of x.a.seq) {
      if (s.t === 'putt') return strokes <= h.par - 2;
      strokes += 1 + s.pen;
    }
    return h.done && strokes <= h.par - 2;
  }

  // Approach misses relative to the pin (yards), for shots from 40 y+.
  // Layups (ball still more than half the distance away, or 60 y+ out) are not aimed at the pin, so they are left out.
  const isLayup = s => s.end && Geo.yds(s.end, s.h.pin) > Math.min(60, s.yd * 0.5);
  function approachMisses(data) {
    return data.shots.filter(s => s.cat === 'APP' && s.yd >= 40 && s.end && !s.pen && !isLayup(s)).map(s => {
      const o = Geo.offsets(s.start, s.end, s.h.pin);
      const prox = s.holed ? 0 : (s.next && s.next.t === 'putt' && s.next.ft ? s.next.ft : Geo.yds(s.end, s.h.pin) * 3);
      return { long: o.long, lat: o.lat, yd: s.yd, prox, onGreen: !!(s.next && s.next.t === 'putt') || s.holed };
    });
  }
  // Tee shots relative to the hole's aim line.
  function teePattern(data, club) {
    return data.shots.filter(s => s.cat === 'OTT' && s.end && s.h.aim && !s.pen && (!club || s.club === club)).map(s => {
      const o = Geo.alongLine(s.start, s.end, s.h.aim);
      return Object.assign(o, { club: s.club, fairway: !!(s.next && s.next.t === 'shot' && s.next.lie === 'fairway') });
    });
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
  const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };

  function puttBands(data) {
    const bands = [[0, 3, '0-3 ft'], [3, 6, '3-6 ft'], [6, 10, '6-10 ft'], [10, 20, '10-20 ft'], [20, 999, '20 ft+']];
    const putts = data.shots.filter(s => s.t === 'putt' && s.ft);
    return bands.map(([lo, hi, name]) => {
      const p = putts.filter(s => s.ft > lo && s.ft <= hi);
      const made = p.filter(s => s.holed).length;
      const tour = p.length ? mean(p.map(s => tourMake(s.ft))) : tourMake((lo + Math.min(hi, 40)) / 2);
      return { name, n: p.length, rate: p.length ? made / p.length : null, tour };
    });
  }

  // Ranked list of where strokes go, with a concrete practice item for each.
  function insights(data, sum) {
    const out = [];
    const leaks = sum.buckets.filter(b => b.n >= 3 && b.perRound < -0.15).sort((a, b) => a.perRound - b.perRound).slice(0, 3);
    leaks.forEach(b => out.push({ title: b.name, lose: b.perRound, body: `${b.n} shots, ${b.perShot.toFixed(2)} per shot vs tour.`, drill: DRILLS[b.k] }));
    const notes = [];
    const miss = approachMisses(data);
    if (miss.length >= 6) {
      const short = miss.filter(m => m.long < -3).length / miss.length;
      const long = miss.filter(m => m.long > 3).length / miss.length;
      const left = miss.filter(m => m.lat < -3).length / miss.length;
      const right = miss.filter(m => m.lat > 3).length / miss.length;
      if (short >= .55) notes.push(`${Math.round(short * 100)}% of your approaches finish short of the pin. Club up: hit the club that carries to the back of the green.`);
      else if (long >= .55) notes.push(`${Math.round(long * 100)}% of your approaches finish past the pin. You hit it farther than you think: club down when the green is firm.`);
      if (Math.max(left, right) >= .6) notes.push(`Approach misses lean ${left > right ? 'left' : 'right'} (${Math.round(Math.max(left, right) * 100)}%). Aim a few yards ${left > right ? 'right' : 'left'} of your target so your pattern centers on it.`);
    }
    const tee = teePattern(data);
    if (tee.length >= 6) {
      const L = tee.filter(t => t.lat < -10).length, Rr = tee.filter(t => t.lat > 10).length;
      if (L + Rr >= 3 && Math.max(L, Rr) / (L + Rr) >= .7) notes.push(`Missed tee shots go ${L > Rr ? 'left' : 'right'} ${Math.round(Math.max(L, Rr) / (L + Rr) * 100)}% of the time. Aim at the ${L > Rr ? 'right' : 'left'} edge of the fairway and let your miss work back to the middle.`);
      const spread = sd(tee.map(t => t.lat));
      notes.push(`Your tee pattern is about ${Math.round(spread * 3.6)} y wide (80% of drives). Holes with hazards closer together than that call for less club or a safer line.`);
    }
    if (sum.pens >= 1) notes.push(`${sum.pens.toFixed(1)} penalty strokes per round. Penalties are the cheapest strokes to save: on tight holes play the club whose pattern fits.`);
    if (sum.threePutts >= 1) notes.push(`${sum.threePutts.toFixed(1)} three-putts per round. Getting first putts from 30 ft+ inside 3 ft would save most of these.`);
    return { leaks: out, notes };
  }

  return { BL, expected, expPutt, tourProx, tourMake, LIES, CAT_NAMES, analyze, catTotals, scoreName, fmt, cls, describe, holeTip, collect, summary, approachMisses, teePattern, puttBands, insights, mean, sd, isGIR };
})();

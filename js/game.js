// Simulation: state, growth, hazards, events, missions and saving.
(() => {
  const G = CC.G = {};
  const N = 12, KEY = 'coralcove.save.v1';
  const CO = G.CO = Object.fromEntries(CC.CORALS.map(c => [c.id, c]));
  const SY = G.SY = Object.fromEntries(CC.SYSTEMS.map(s => [s.id, s]));
  let S = null, cov = [], gTimers = {}, saveT = 0, healthT = 0, algaeT = 0, filterT = 0, driftT = 0;
  G.power = { cap: 0, use: 0, ratio: 1 };
  G.health = 0;
  const emit = (e, d) => CC.UI && CC.UI.on && CC.UI.on(e, d);
  const sync = (i, fall) => CC.W && CC.W.ready && CC.W.syncTile(i, fall);
  const rand = (a, b) => a + Math.random() * (b - a);
  const nb = (i, r, f) => { const x = i % N, y = Math.floor(i / N); for (let yy = Math.max(0, y - r); yy <= Math.min(N - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(N - 1, x + r); xx++) f(yy * N + xx); };
  G.nb = nb;

  // the seabed layout is fully determined by a seed, so save codes only store the seed
  function layout(seed) {
    const r = CC.M.rng(seed), tiles = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const zz = j + Math.round(Math.sin(i * 0.75 + r() * 0.6) * 0.8);
      const z = zz < 4 ? 0 : zz < 8 ? 1 : 2;
      const dc = Math.max(Math.abs(i - 5.5), Math.abs(j - 5.5));
      let t = 'sand';
      const q = r();
      if (dc > 2) { if (q < 0.06) t = 'rock'; else if (q < 0.36) t = 'rubble'; }
      let tr = '';
      const q2 = r();
      if (t !== 'rock') tr = q2 < 0.1 ? 'seep' : q2 < 0.18 ? 'spring' : q2 < 0.28 ? 'silt' : '';
      tiles.push({ t, z, tr, rv: 0, al: 0, db: 0, c: null, s: null });
    }
    return tiles;
  }
  function newState(seed) {
    seed = seed || (Date.now() % 100000) + 1;
    return { v: 1, seed, shells: 60, t: 0, done: 0, stats: { planted: 0, harvested: 0, cleared: 0, starfish: 0, lost: 0 }, base: null, tiles: layout(seed), stars: [], sid: 1, ev: { q: [], a: [], next: 40 }, temp: 27, poll: 0, dbNext: 45, mt: 0, hm: null, saved: Date.now(), welcomed: 0, sound: 1 };
  }

  // ---------- save codes (old-school passwords) ----------
  // Bits are packed, checksummed, and written with 32 easy-to-read characters (no 0/O or 1/I).
  const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const CKIND = CC.CORALS.map(c => c.id), SKIND = CC.SYSTEMS.map(s => s.id), TT = ['sand', 'rubble', 'rock'], TR = ['', 'seep', 'spring', 'silt'];
  const STATW = [['planted', 12], ['harvested', 14], ['cleared', 10], ['starfish', 12], ['lost', 10]];
  const checksum = bits => { let h = 1709; for (const b of bits) h = (h * 31 + b + 7) % 4093; return h; };
  G.makeCode = () => {
    const b = [], w = (v, n) => { v = Math.max(0, Math.min(2 ** n - 1, Math.floor(v))); for (let i = n - 1; i >= 0; i--) b.push(Math.floor(v / 2 ** i) % 2); };
    const legacy = !S.seed;
    w(1, 3); w(legacy ? 1 : 0, 1);
    if (legacy) S.tiles.forEach(t => { w(TT.indexOf(t.t), 2); w(t.z, 2); w(TR.indexOf(t.tr), 2); });
    else w(S.seed, 17);
    w(S.done, 4); w(S.shells, 20); w(S.sound ? 1 : 0, 1);
    STATW.forEach(([k, n]) => w(S.stats[k], n));
    if (!legacy) {
      const base = layout(S.seed), diff = [];
      S.tiles.forEach((t, i) => { if (t.t !== base[i].t) diff.push(i); });
      w(diff.length, 8); diff.forEach(i => w(i, 8));
    }
    // things on tiles: 4-bit kind (1-8 coral, 9-15 gadget) + 2-bit stage/level
    const items = [];
    S.tiles.forEach((t, i) => {
      if (t.c) items.push([i, 1 + CKIND.indexOf(t.c.k), t.c.st]);
      else if (t.s) items.push([i, 9 + SKIND.indexOf(t.s.k), t.s.lv - 1]);
    });
    const dense = 144 + items.length * 6 < 8 + items.length * 14;
    w(dense ? 1 : 0, 1);
    if (dense) {
      const at = new Map(items.map(x => [x[0], x]));
      for (let i = 0; i < N * N; i++) w(at.has(i) ? 1 : 0, 1);
      items.forEach(x => { w(x[1], 4); w(x[2], 2); });
    } else { w(items.length, 8); items.forEach(x => { w(x[0], 8); w(x[1], 4); w(x[2], 2); }); }
    w(checksum(b), 12);
    while (b.length % 5) b.push(0);
    let out = '';
    for (let i = 0; i < b.length; i += 5) out += ABC[b[i] * 16 + b[i + 1] * 8 + b[i + 2] * 4 + b[i + 3] * 2 + b[i + 4]];
    return out.match(/.{1,4}/g).join('-');
  };
  // returns an error message, or '' on success (state replaced)
  G.applyCode = code => {
    const ch = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (ch.length < 20) return 'That code is too short.';
    const bits = [];
    for (const c of ch) { const v = ABC.indexOf(c); if (v < 0) return `“${c}” isn't used in codes. Check for typos (codes never use 0, 1, I or O).`; for (let i = 4; i >= 0; i--) bits.push((v >> i) & 1); }
    let p = 0;
    const r = n => { if (p + n > bits.length) throw new Error('short'); let v = 0; for (let i = 0; i < n; i++) v = v * 2 + bits[p++]; return v; };
    try {
      if (r(3) !== 1) return 'That code is from a different version.';
      const legacy = r(1);
      let tiles, seed = 0;
      if (legacy) { tiles = []; for (let i = 0; i < N * N; i++) { const t = TT[r(2)], z = r(2), tr = TR[r(2)]; if (!t || z > 2) throw new Error('bad'); tiles.push({ t, z, tr, rv: 0, al: 0, db: 0, c: null, s: null }); } }
      else { seed = r(17); if (!seed) throw new Error('bad'); tiles = layout(seed); }
      const st = newState(seed || 1);
      st.seed = seed || 0; st.tiles = tiles;
      st.done = Math.min(CC.MISSIONS.length, r(4)); st.shells = r(20); st.sound = r(1);
      STATW.forEach(([k, n]) => { st.stats[k] = r(n); });
      if (!legacy) { const n = r(8); for (let k = 0; k < n; k++) { const t = tiles[r(8)]; if (!t || t.t === 'rock') throw new Error('bad'); t.t = t.t === 'sand' ? 'rubble' : 'sand'; } }
      const put = (i, kind, ex) => {
        const t = tiles[i];
        if (!t || !kind) throw new Error('bad');
        if (kind <= 8) t.c = { k: CKIND[kind - 1], st: ex, g: 0, hp: 100, sx: 0, bl: 0 };
        else t.s = { k: SKIND[kind - 9], lv: ex + 1 };
        if ((t.c && (!t.c.k || ex > 2)) || (t.s && !t.s.k)) throw new Error('bad');
      };
      if (r(1)) { const occ = []; for (let i = 0; i < N * N; i++) if (r(1)) occ.push(i); occ.forEach(i => { const k = r(4); put(i, k, r(2)); }); }
      else { const n = r(8); for (let k = 0; k < n; k++) { const i = r(8), kk = r(4); put(i, kk, r(2)); } }
      const body = bits.slice(0, p), ck = r(12);
      if (ck !== checksum(body)) return 'That code doesn’t add up. Check each character carefully.';
      if (bits.slice(p).some(x => x)) return 'That code has extra characters at the end.';
      st.welcomed = 1;
      st.base = JSON.parse(JSON.stringify(st.stats));
      S = G.S = st;
      G.recalc(); G.computeHealth();
      G.save();
      return '';
    } catch (e) { return 'That code doesn’t look right. Check for missing or mistyped characters.'; }
  };

  G.load = hot => {
    let d = hot && hot.v === 1 && hot.tiles ? hot : null;
    if (!d) try { const raw = localStorage.getItem(KEY); if (raw) { const p = JSON.parse(raw); if (p && p.v === 1 && p.tiles && p.tiles.length === N * N) d = p; } } catch (e) { /* storage unavailable */ }
    S = G.S = d || newState();
    if (!S.base) S.base = JSON.parse(JSON.stringify(S.stats));
    G.recalc();
    G.computeHealth();
    // catch-up growth while away (max 15 minutes, no hazards)
    const away = Math.min(900, Math.max(0, (Date.now() - (S.saved || Date.now())) / 1000));
    G.away = 0;
    if (d && away > 20) {
      S._off = 1;
      for (let k = 0; k < away; k++) G.tick(1);
      delete S._off;
      G.away = away;
    }
  };
  G.reset = () => { try { localStorage.removeItem(KEY); } catch (e) { } S = G.S = newState(); S.welcomed = 1; G.recalc(); G.computeHealth(); };
  G.save = () => { S.saved = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } };
  G.snapshot = () => { S.saved = Date.now(); return S; };

  // ---------- coverage from gadgets ----------
  G.recalc = () => {
    let cap = 0, use = 0;
    S.tiles.forEach(t => { if (t.s) { const p = SY[t.s.k].power[t.s.lv - 1]; if (p > 0) cap += p; else use -= p; } });
    const ratio = use === 0 ? 1 : Math.min(1, cap / use);
    G.power = { cap, use, ratio };
    cov = S.tiles.map(() => ({ boost: 0, cool: 0, filter: 0, heal: 0, sensed: 0 }));
    S.tiles.forEach((t, i) => {
      if (!t.s) return;
      const d = SY[t.s.k], l = t.s.lv - 1, r = d.radius[l], eff = d.power[l] < 0 ? ratio : 1;
      if (eff <= 0) return;
      nb(i, r, j => {
        const c = cov[j];
        if (d.id === 'sensor') { c.sensed = 1; c.boost += d.growth[l] * eff; if (!S.tiles[j].rv) { S.tiles[j].rv = 1; sync(j); } }
        else if (d.id === 'filter') c.filter = 1;
        else if (d.id === 'chill') c.cool = Math.max(c.cool, d.cool[l] * eff);
        else if (d.id === 'feeder') c.boost += d.growth[l] * eff;
        else if (d.id === 'biorock') { c.boost += d.growth[l] * eff; c.heal += d.heal[l] * eff; }
      });
    });
  };
  G.cov = i => cov[i];
  G.countSys = k => S.tiles.reduce((n, t) => n + (t.s && t.s.k === k ? 1 : 0), 0);
  G.hasSensor = () => G.countSys('sensor') > 0 && G.power.ratio > 0;
  G.sensorLead = () => { let l = 0; if (G.power.ratio <= 0) return 0; S.tiles.forEach(t => { if (t.s && t.s.k === 'sensor') l = Math.max(l, SY.sensor.lead[t.s.lv - 1]); }); return l; };
  G.speciesCount = () => new Set(S.tiles.filter(t => t.c).map(t => t.c.k)).size;
  G.active = k => S.ev.a.some(a => a.k === k);

  // growth multiplier and its reasons for a coral kind on tile i
  G.growthInfo = (i, k) => {
    const t = S.tiles[i], c = CO[k], cv = cov[i], f = [];
    const zf = c.zone < 0 ? 1 : c.zone === t.z ? 1.25 : Math.abs(c.zone - t.z) === 1 ? 0.85 : 0.6;
    if (zf !== 1) f.push([(zf > 1 ? 'Perfect depth: ' : 'Wrong depth: ') + CC.ZONES[t.z], zf]);
    if (t.tr === 'seep') f.push(['Nutrient seep', 1.35]);
    if (t.tr === 'silt') f.push(['Silty patch', 0.65]);
    if (t.al) f.push(['Smothered by algae', 0.5]);
    if (t.db) f.push(['Litter shading it', 0.8]);
    if (S.poll > 0.02 && !cv.filter) f.push(['Murky water', Math.max(0.3, 1 - 0.45 * S.poll / c.poll)]);
    if (cv.boost > 0) f.push(['Gadget boost', 1 + cv.boost]);
    if (G.active('plankton')) f.push(['Plankton bloom', 1.5]);
    const kinds = new Set();
    nb(i, 1, j => { if (j !== i && S.tiles[j].c && S.tiles[j].c.k !== k) kinds.add(S.tiles[j].c.k); });
    if (kinds.size) f.push(['Diverse neighbours', 1 + 0.05 * Math.min(4, kinds.size)]);
    if (t.c && t.c.bl) f.push(['Bleached: not growing', 0]);
    let m = 1;
    for (const x of f) m *= x[1];
    return { m, f };
  };

  // ---------- actions ----------
  G.can = (mode, i) => {
    const t = S.tiles[i];
    if (!t) return 'Nothing here';
    if (mode.t === 'clear') return t.t === 'rubble' ? (S.shells < 8 ? 'Need 8 shells' : '') : 'Only rubble needs clearing';
    if (t.t === 'rock') return 'A big rock sits here';
    if (t.t === 'rubble') return 'Clear the rubble first';
    if (t.c || t.s) return 'This spot is taken';
    const d = mode.t === 'coral' ? CO[mode.k] : SY[mode.k];
    if (S.shells < d.cost) return `Need ${d.cost} shells`;
    return '';
  };
  const fail = msg => { emit('msg', msg); return false; };
  G.plant = (i, k) => {
    const why = G.can({ t: 'coral', k }, i);
    if (why) return fail(why);
    const c = CO[k];
    S.shells -= c.cost;
    S.tiles[i].c = { k, st: 0, g: 0, hp: 100, sx: 0, bl: 0 };
    S.stats.planted++;
    sync(i);
    emit('plant', { i, cost: c.cost });
    return true;
  };
  G.harvest = i => {
    const t = S.tiles[i], c = t.c;
    if (!c || c.st < 2) return false;
    const v = Math.round(CO[c.k].value * (c.hp >= 50 ? 1 : 0.5));
    S.shells += v;
    c.st = 1; c.g = 0;
    S.stats.harvested++;
    emit('harvest', { i, v });
    return true;
  };
  G.clear = i => {
    const why = G.can({ t: 'clear' }, i);
    if (why) return fail(why);
    const t = S.tiles[i];
    S.shells -= 8; t.t = 'sand'; t.al = 0;
    S.stats.cleared++;
    sync(i);
    emit('clear', { i });
    return true;
  };
  G.scrub = i => { const t = S.tiles[i]; if (!t.al) return false; t.al = 0; sync(i); emit('scrub', { i }); return true; };
  G.collect = i => { const t = S.tiles[i]; if (!t.db) return false; t.db = 0; S.shells += 4; sync(i); emit('collect', { i, v: 4 }); return true; };
  G.build = (i, k) => {
    const why = G.can({ t: 'sys', k }, i);
    if (why) return fail(why);
    S.shells -= SY[k].cost;
    S.tiles[i].s = { k, lv: 1 };
    G.recalc(); sync(i);
    emit('build', { i, k });
    return true;
  };
  G.upgrade = i => {
    const s = S.tiles[i].s;
    if (!s || s.lv >= 3) return false;
    const cost = SY[s.k].up[s.lv - 1];
    if (S.shells < cost) return fail(`Need ${cost} shells`);
    S.shells -= cost; s.lv++;
    G.recalc(); sync(i);
    emit('upgrade', { i, k: s.k, lv: s.lv });
    return true;
  };
  G.remove = i => {
    const t = S.tiles[i];
    if (t.s) {
      const d = SY[t.s.k];
      let spent = d.cost;
      for (let l = 1; l < t.s.lv; l++) spent += d.up[l - 1];
      const back = Math.floor(spent / 2);
      S.shells += back; t.s = null;
      G.recalc(); sync(i);
      emit('removed', { i, v: back });
    } else if (t.c) { t.c = null; sync(i); emit('removed', { i, v: 0 }); }
  };
  G.removeStar = id => {
    const k = S.stars.findIndex(s => s.id === id);
    if (k < 0) return;
    const s = S.stars[k];
    S.stars.splice(k, 1);
    S.stats.starfish++;
    S.shells += 5;
    emit('star', { x: s.x, z: s.z, v: 5 });
  };

  // ---------- hazards ----------
  function spawnStars(n) {
    for (let k = 0; k < n; k++) {
      const side = Math.floor(Math.random() * 4), u = rand(-5.5, 5.5), e = 7.2;
      const [x, z] = [[-e, u], [e, u], [u, -e], [u, e]][side];
      S.stars.push({ id: S.sid++, x, z, tg: -1, eat: 0 });
    }
  }
  function stepStars(dt) {
    for (const s of S.stars) {
      if (s.tg < 0 || !S.tiles[s.tg].c) {
        let best = -1, bd = 1e9;
        S.tiles.forEach((t, i) => { if (t.c) { const p = CC.W.pos(i), d = Math.hypot(p.x - s.x, p.z - s.z); if (d < bd) { bd = d; best = i; } } });
        s.tg = best; s.eat = 0;
      }
      let tx = 0, tz = 0;
      if (s.tg >= 0) { const p = CC.W.pos(s.tg); tx = p.x; tz = p.z; }
      const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
      if (s.tg >= 0 && d < 0.12) {
        s.eat = 1;
        const c = S.tiles[s.tg].c;
        c.hp -= dt * 5; c.ea = S.t;
      } else if (d > 0.05) {
        s.eat = 0;
        const sp = 0.32 * dt / d;
        s.x += dx * sp; s.z += dz * sp;
      }
    }
    // star guard bots
    S.tiles.forEach((t, i) => {
      if (!t.s || t.s.k !== 'guard' || G.power.ratio <= 0) return;
      gTimers[i] = (gTimers[i] || 0) - dt;
      if (gTimers[i] > 0) return;
      const r = SY.guard.radius[t.s.lv - 1], x = i % N, y = Math.floor(i / N);
      const k = S.stars.findIndex(s => { const j = CC.W.tileAt(s.x, s.z); return j >= 0 && Math.abs(j % N - x) <= r && Math.abs(Math.floor(j / N) - y) <= r; });
      if (k < 0) { gTimers[i] = 0.3; return; }
      const s = S.stars[k];
      S.stars.splice(k, 1);
      S.stats.starfish++;
      S.shells += 3;
      gTimers[i] = SY.guard.rate[t.s.lv - 1] / G.power.ratio;
      emit('zap', { i, x: s.x, z: s.z });
    });
  }

  function queueEvent(k, at, forced) { S.ev.q.push({ k, at, w: 0, f: forced ? 1 : 0 }); }
  function fire(k) {
    const E = CC.EVENTS[k];
    if (E.dur) S.ev.a.push({ k, start: S.t, end: S.t + E.dur });
    if (k === 'algae') {
      const pool = S.tiles.map((t, i) => i).filter(i => S.tiles[i].t !== 'rock' && !S.tiles[i].al && !cov[i].filter);
      for (let n = 0; n < 4 && pool.length; n++) { const i = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; S.tiles[i].al = 1; sync(i); }
    }
    if (k === 'stars') spawnStars(3 + Math.floor(Math.random() * 2));
    if (k === 'spawn') {
      let total = 0;
      S.tiles.forEach((t, i) => { if (t.c && t.c.st === 2) { total += 6; emit('spawnBurst', { i }); } });
      S.shells += total;
      E.start2 = total ? `+${total} shells from spawning corals.` : 'Grow some corals to full size to earn spawning bonuses.';
    }
    if (k === 'parrot') S.tiles.forEach((t, i) => { if (t.al) { t.al = 0; sync(i); } });
    emit('event', { k });
  }

  function stepEvents(dt) {
    // temperature & water
    let heat = 0, poll = 0;
    for (const a of S.ev.a) {
      const ramp = Math.max(0, Math.min(1, (S.t - a.start) / 6, (a.end - S.t) / 6));
      if (a.k === 'heat') heat = Math.max(heat, ramp);
      if (a.k === 'runoff') poll = Math.max(poll, ramp);
    }
    S.temp = 27 + 4 * heat;
    S.poll = poll;
    for (let n = S.ev.a.length - 1; n >= 0; n--) {
      const a = S.ev.a[n];
      if (S.t >= a.end) {
        S.ev.a.splice(n, 1);
        emit('eventEnd', { k: a.k });
        if (a.k === 'heat' && S.done === 7 && S.hm) {
          const lost = S.stats.lost - S.base.lost, alive = S.tiles.filter(t => t.c).length;
          if (!lost && alive >= 3) S.hm.ok = 1;
          else {
            emit('fail', lost ? `${lost} coral${lost > 1 ? 's' : ''} didn't make it. Another heat wave is coming. Try Chill pumps or tougher corals.` : 'Have at least 3 corals on the reef when the heat wave ends. Another one is coming.');
            S.base.lost = S.stats.lost;
            queueEvent('heat', S.t + 60, true);
          }
        }
      }
    }
    const lead = G.sensorLead();
    for (let n = S.ev.q.length - 1; n >= 0; n--) {
      const q = S.ev.q[n], L = q.f ? 999 : lead;
      if (!q.w && L > 0 && S.t >= q.at - L) { q.w = 1; emit('warn', q); }
      if (S.t >= q.at) { S.ev.q.splice(n, 1); fire(q.k); }
    }
    // random events
    if (S.done >= 4 && S.done !== 7 && !S.next && !S.ev.q.length && S.t >= S.ev.next) {
      const d = S.done, pool = ['plankton', 'spawn'];
      if (d >= 5) pool.push('algae', 'parrot');
      if (d >= 7) pool.push('stars', 'stars');
      if (d >= 8) pool.push('heat', 'runoff', 'heat');
      const k = pool[Math.floor(Math.random() * pool.length)];
      if (!(CC.EVENTS[k].dur && G.active(k))) queueEvent(k, S.t + 30);
      S.ev.next = S.t + 30 + rand(40, 75);
    }
    // heat-wave mission always has a wave on the way
    if (S.done === 7 && !S.next && !S.ev.q.length && !G.active('heat') && !(S.hm && S.hm.ok)) { S.hm = S.hm || { ok: 0 }; queueEvent('heat', S.t + 35, true); }
    // starfish mission needs starfish to hunt
    if (S.done === 6 && !S.next && S.stars.length < 2 && S.t > S.mt) { spawnStars(3); S.mt = S.t + 18; }
    // algae creeps
    // slow, capped spread so it stays a chore rather than a flood
    algaeT += dt;
    if (algaeT > 20) {
      algaeT = 0;
      let count = S.tiles.reduce((n, t) => n + t.al, 0);
      S.tiles.forEach((t, i) => {
        if (!t.al || count >= G.ALGAE_CAP || Math.random() > 0.1) return;
        count++;
        const opts = [];
        nb(i, 1, j => { if (j !== i && !S.tiles[j].al && S.tiles[j].t !== 'rock' && !cov[j].filter) opts.push(j); });
        if (opts.length) { const j = opts[Math.floor(Math.random() * opts.length)]; S.tiles[j].al = 1; sync(j); }
      });
    }
    filterT += dt;
    if (filterT > 5) {
      filterT = 0;
      S.tiles.forEach((t, i) => { if (t.al && cov[i].filter) { t.al = 0; sync(i); emit('scrub', { i, auto: 1 }); } });
    }
    // drifting litter
    if (S.done >= 2 && S.t >= S.dbNext) {
      const pool = S.tiles.map((t, i) => i).filter(i => S.tiles[i].t !== 'rock' && !S.tiles[i].db && !S.tiles[i].s);
      if (pool.length) { const i = pool[Math.floor(Math.random() * pool.length)]; S.tiles[i].db = 1; sync(i, true); }
      S.dbNext = S.t + rand(35, 60);
    }
    driftT += dt;
    if (driftT > 0.4) { driftT = 0; if (G.active('plankton')) emit('drift', { c: '#c6ff7a', n: 6 }); }
  }

  // ---------- missions ----------
  function startMission() {
    S.base = JSON.parse(JSON.stringify(S.stats));
    const m = CC.MISSIONS[S.done];
    if (!m) return;
    if (m.start === 'stars') { spawnStars(3); S.mt = S.t + 18; }
    if (m.start === 'heat') { S.hm = { ok: 0 }; queueEvent('heat', S.t + 35, true); }
  }
  function checkMission() {
    const m = CC.MISSIONS[S.done];
    if (!m || S.next) return;
    const [cur, need] = m.goal(G);
    if (cur < need) return;
    S.shells += m.reward;
    const idx = S.done;
    S.done++;
    const unlocks = CC.CORALS.filter(c => c.unlock === S.done).map(c => c.name).concat(CC.SYSTEMS.filter(s => s.unlock === S.done).map(s => s.name));
    emit('mission', { idx, m, unlocks });
    // give players a breather before the next mission begins
    if (S.done < CC.MISSIONS.length) { S.next = S.t + G.BREAK; S.lu = unlocks; }
  }
  G.BREAK = 30;
  G.breakLeft = () => S.next ? Math.max(0, S.next - S.t) : 0;
  G.progress = () => { const m = CC.MISSIONS[S.done]; if (!m) return null; const [c, n] = m.goal(G); return { m, c: Math.min(c, n), n }; };

  G.ALGAE_CAP = 10;
  // reef health and the pieces that make it up (shown to the player on request)
  G.healthParts = () => {
    let pts = 0, al = 0, bl = 0, weak = 0, n = 0;
    const sp = new Set();
    S.tiles.forEach(t => {
      if (t.al) al++;
      if (!t.c) return;
      n++;
      if (t.c.bl) bl++;
      if (t.c.hp < 50) weak++;
      pts += [0.25, 0.55, 1][t.c.st] * (t.c.bl ? 0.6 : 1) * Math.max(0, t.c.hp) / 100;
      sp.add(t.c.k);
    });
    const cover = Math.min(1, pts / 22), species = sp.size;
    const algaePen = Math.min(10, Math.round(al * 0.6)), starPen = Math.min(8, S.stars.length);
    const base = 100 * (0.65 * cover + 0.25 * species / CC.CORALS.length + 0.1 * (1 - S.poll));
    return { cover, species, corals: n, algae: al, algaePen, stars: S.stars.length, starPen, bleached: bl, weak, murky: S.poll, health: Math.max(0, Math.min(100, Math.round(base - algaePen - starPen))) };
  };
  G.computeHealth = () => { G.health = G.healthParts().health; return G.health; };
  G.stage = () => { let k = 0; CC.STAGES.forEach((s, i) => { if (G.health >= s[0]) k = i; }); return k; };

  // ---------- main tick ----------
  G.tick = dt => {
    S.t += dt;
    const off = S._off;
    if (!off) { stepEvents(dt); stepStars(dt); }
    if (S.next && S.t >= S.next) { S.next = 0; S.lu = null; startMission(); emit('missionStart', { m: CC.MISSIONS[S.done] }); }
    const hot = S.temp > 29.5;
    S.tiles.forEach((t, i) => {
      const c = t.c;
      if (!c) return;
      const d = CO[c.k], cv = cov[i];
      if (hot) {
        const prot = Math.min(1, cv.cool + (t.tr === 'spring' ? 0.5 : 0));
        c.sx = Math.min(1.5, c.sx + dt * 0.09 * (1 - prot) * (S.temp - 29) / d.heat);
      } else c.sx = Math.max(0, c.sx - dt * 0.04);
      if (c.sx >= 1 && !c.bl) { c.bl = 1; emit('bleach', { i }); }
      if (c.bl && c.sx < 0.4) c.bl = 0;
      let stressed = false;
      // fragile corals (low heat tolerance) take far more damage while bleached in hot water
      if (c.bl && hot) { c.hp -= dt * (6 * Math.max(0, 1.6 - d.heat) + 0.4); stressed = true; }
      if (S.poll > 0.05 && !cv.filter) { c.hp -= dt * 0.5 * S.poll / d.poll; stressed = true; }
      if (c.ea && S.t - c.ea < 0.5) stressed = true;
      if (!stressed) c.hp = Math.min(100, c.hp + dt * ((c.bl ? 0.4 : 1.2) + cv.heal));
      if (c.hp <= 0) {
        t.c = null; t.t = 'rubble';
        S.stats.lost++;
        sync(i);
        emit('lost', { i, k: c.k });
        return;
      }
      if (c.st < 2 && !c.bl) {
        c.g += dt * G.growthInfo(i, c.k).m / d.time;
        if (c.g >= 1) { c.st++; c.g = 0; if (c.st === 2 && !off) emit('mature', { i }); }
      }
    });
    if (off) return;
    healthT += dt;
    if (healthT > 0.5) { healthT = 0; G.computeHealth(); checkMission(); }
    saveT += dt;
    if (saveT > 5) { saveT = 0; G.save(); }
  };
})();

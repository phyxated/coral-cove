// 3D world: renderer, orbit camera, reef tiles, gadgets and effects.
(() => {
  const T = THREE, M = CC.M;
  const W = CC.W = {};
  const N = 12, H = [0.75, 0.38, 0], BOTTOM = -0.4;
  W.N = N; W.H = H;
  W.wx = i => i - (N - 1) / 2;
  W.tileAt = (x, z) => { const i = Math.round(x + (N - 1) / 2), j = Math.round(z + (N - 1) / 2); return (i < 0 || j < 0 || i >= N || j >= N) ? -1 : j * N + i; };
  W.pos = i => ({ x: W.wx(i % N), z: W.wx(Math.floor(i / N)) });
  W.top = i => i < 0 ? BOTTOM : H[CC.G.S.tiles[i].z];

  let R, scene, cam, hemi, sun, tileRoot, starRoot, fxPts, bubPts;
  const tiles = [];
  W.tiles = tiles;
  const clock = { t: 0 };

  W.init = (el, S) => {
    R = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!window.CC_SHOT });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    el.appendChild(R.domElement);
    scene = new T.Scene();
    W.scene = scene;
    scene.background = new T.Color('#27a9bd');
    scene.fog = new T.Fog('#27a9bd', 20, 50);
    cam = new T.PerspectiveCamera(42, 1, 0.1, 140);
    W.camera = cam;
    hemi = new T.HemisphereLight('#9fe6ff', '#d9b98a', 0.55);
    sun = new T.DirectionalLight('#ffffff', 0.5);
    sun.position.set(6, 14, 4);
    scene.add(hemi, sun);
    tileRoot = new T.Group(); starRoot = new T.Group();
    scene.add(tileRoot, starRoot);
    buildGround(S);
    buildFx();
    CC.Life.init(scene);
    initControls(R.domElement);
    resize();
    window.addEventListener('resize', resize);
    W.ready = true;
    for (let i = 0; i < N * N; i++) W.syncTile(i);
  };

  function resize() {
    const el = R.domElement.parentElement, w = el.clientWidth, h = el.clientHeight;
    R.setSize(w, h);
    cam.aspect = w / h;
    // pull back a little on tall/narrow screens so the whole reef fits
    camState.fit = w < h ? 1.45 : w < 900 ? 1.15 : 1;
    cam.updateProjectionMatrix();
  }

  // ---------- ground & tiles ----------
  const caustic = M.tex.caustic;
  const sandMats = ['#f2d79c', '#e2c084', '#cfa86e'].map(c => M.toon(c, { emissive: new T.Color('#fff4c8'), emissiveIntensity: 0.22, emissiveMap: caustic }));
  const rubbleMat = M.toon('#9c917c', { emissive: new T.Color('#ffffff'), emissiveIntensity: 0.12, emissiveMap: caustic });
  const boxGeo = H.map(h => new T.BoxGeometry(0.96, h - BOTTOM, 0.96));
  const overlayGeo = new T.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
  const decals = {
    seep: M.tex.decal(['rgba(170,255,120,.95)', 'rgba(90,220,120,.45)']),
    spring: M.tex.decal(['rgba(170,235,255,.95)', 'rgba(80,170,255,.45)']),
    silt: M.tex.decal(['rgba(120,90,50,.85)', 'rgba(140,110,70,.45)']),
  };

  function buildGround(S) {
    const r = M.rng(42);
    const floor = new T.Mesh(new T.CircleGeometry(80, 48).rotateX(-Math.PI / 2), M.toon('#b99d6c', { emissive: new T.Color('#fff4c8'), emissiveIntensity: 0.18, emissiveMap: caustic }));
    floor.position.y = BOTTOM;
    scene.add(floor);
    for (let i = 0; i < N * N; i++) {
      const p = W.pos(i), z = S.tiles[i].z;
      const g = new T.Group();
      g.position.set(p.x, H[z], p.z);
      g.userData.pick = { kind: 'tile', i };
      const box = new T.Mesh(boxGeo[z], sandMats[z]);
      box.position.y = -(H[z] - BOTTOM) / 2;
      g.add(box);
      const ov = new T.Mesh(overlayGeo, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthWrite: false }));
      ov.position.y = 0.015; ov.visible = false; ov.renderOrder = 2;
      g.add(ov);
      const spark = new T.Sprite(new T.SpriteMaterial({ map: M.tex.spark, depthWrite: false, transparent: true }));
      spark.scale.setScalar(0.45); spark.visible = false; g.add(spark);
      const alert = new T.Sprite(new T.SpriteMaterial({ map: M.tex.alert, depthWrite: false, depthTest: false, transparent: true }));
      alert.scale.setScalar(0.32); alert.visible = false; alert.renderOrder = 5; g.add(alert);
      tileRoot.add(g);
      tiles.push({ g, box, ov, spark, alert, kids: {}, type: null, cs: 0, phase: r() * 6 });
    }
    // decor around the plot: rocks, kelp, wild coral clumps
    const ring = (min, max) => { const a = r() * Math.PI * 2, d = min + r() * (max - min); return [Math.cos(a) * d, Math.sin(a) * d]; };
    for (let k = 0; k < 40; k++) {
      const [x, z] = ring(9, 26);
      const rock = M.rock(r, 1 + r() * 3.5, r() < 0.5 ? '#9a8fb0' : '#8fa3a8');
      rock.position.set(x, BOTTOM + 0.1, z);
      scene.add(rock);
    }
    const kelpMat = M.toon('#3f9e4d', { side: T.DoubleSide });
    const kelpMat2 = M.toon('#5cbf5a', { side: T.DoubleSide });
    const segGeo = new T.PlaneGeometry(0.28, 0.7).translate(0, 0.35, 0);
    W.kelp = [];
    for (let k = 0; k < 26; k++) {
      const [x, z] = ring(7.6, 16);
      let parent = new T.Group();
      parent.position.set(x, BOTTOM, z);
      parent.rotation.y = r() * 6;
      scene.add(parent);
      const n = 4 + Math.floor(r() * 5), ph = r() * 6, mat = r() < 0.5 ? kelpMat : kelpMat2;
      for (let s = 0; s < n; s++) {
        const m = new T.Mesh(segGeo, mat);
        m.scale.set(1 - s * 0.06, 1, 1);
        if (s) m.position.y = 0.66;
        parent.add(m);
        W.kelp.push({ m, ph: ph + s * 0.5 });
        parent = m;
      }
    }
    const wild = ['brain', 'staghorn', 'bubble', 'table', 'seafan', 'pillar'];
    for (let k = 0; k < 22; k++) {
      const [x, z] = ring(7.4, 13);
      const id = wild[k % wild.length];
      const m = new T.Mesh(M.coralGeo(id, k % 3), M.coralMat(id));
      m.position.set(x, BOTTOM, z); m.scale.setScalar(0.7 + r() * 0.8); m.rotation.y = r() * 6;
      m.userData.wild = 1;
      m.material.color.setScalar(0.62);
      scene.add(m);
      W.wildCorals = (W.wildCorals || []).concat(m);
    }
    // light rays
    W.rays = [];
    const rayMat = new T.MeshBasicMaterial({ map: M.tex.ray, transparent: true, opacity: 0.14, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
    for (let k = 0; k < 7; k++) {
      const m = new T.Mesh(new T.PlaneGeometry(1.4 + r() * 1.8, 18), rayMat.clone());
      m.position.set((r() - 0.5) * 18, 8, (r() - 0.5) * 18);
      m.rotation.z = 0.25;
      m.userData.ph = r() * 6;
      scene.add(m); W.rays.push(m);
    }
  }

  function setKid(t, key, obj, y = 0) {
    if (t.kids[key]) { t.g.remove(t.kids[key]); }
    t.kids[key] = obj || null;
    if (obj) { obj.position.y += y; t.g.add(obj); }
  }

  W.syncTile = (i, fall) => {
    if (!W.ready) return;
    const s = CC.G.S.tiles[i], t = tiles[i];
    if (t.type !== s.t) {
      t.type = s.t;
      t.box.material = s.t === 'rubble' ? rubbleMat : sandMats[s.z];
      setKid(t, 'rub', s.t === 'rubble' ? new T.Mesh(M.rubbleGeo, M.vmat()) : null);
      if (s.t === 'rock' && !t.kids.rock) { const rr = M.rng(i + 1); setKid(t, 'rock', M.rock(rr, 1.3, '#a596b8')); }
    }
    if (!!t.kids.al !== !!s.al) setKid(t, 'al', s.al ? new T.Mesh(M.algaeGeo, M.vmat()) : null);
    if (!!t.kids.db !== !!s.db) {
      if (s.db) {
        const d = M.debris(M.rng(i * 7 + Math.floor(CC.G.S.t)));
        d.userData.pick = { kind: 'debris', i };
        d.userData.fall = fall ? 9 : 0;
        d.rotation.y = i;
        setKid(t, 'db', d, 0.02);
      } else setKid(t, 'db', null);
    }
    const tr = s.rv ? s.tr : '';
    if (t.tr !== tr) {
      t.tr = tr;
      let d = null;
      if (tr) {
        d = new T.Mesh(new T.CircleGeometry(0.42, 24).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: decals[tr], transparent: true, depthWrite: false }));
        d.position.y = 0.01; d.renderOrder = 1;
      }
      setKid(t, 'tr', d);
    }
    const ck = s.c ? s.c.k : '';
    if (t.ck !== ck) {
      t.ck = ck;
      let m = null;
      if (ck) {
        m = new T.Mesh(M.coralGeo(ck, i % 3), M.coralMat(ck));
        m.rotation.y = i * 1.7;
        t.cs = 0.05;
      }
      setKid(t, 'cor', m);
    }
    const sk = s.s ? s.s.k + s.s.lv : '';
    if (t.sk !== sk) { t.sk = sk; setKid(t, 'sys', s.s ? M.system(s.s.k, s.s.lv) : null); }
  };

  // after a save code replaces the state: reset every tile to the new layout
  W.rebuild = () => {
    const S = CC.G.S;
    tiles.forEach((t, i) => {
      for (const k of Object.keys(t.kids)) setKid(t, k, null);
      const z = S.tiles[i].z;
      t.g.position.y = H[z];
      t.box.geometry = boxGeo[z];
      t.box.position.y = -(H[z] - BOTTOM) / 2;
      t.type = t.tr = t.ck = t.sk = undefined;
      t.cs = 0;
      W.syncTile(i);
    });
  };

  // ---------- overlay / ghost ----------
  let lastOv = [];
  W.overlay = map => {
    for (const i of lastOv) tiles[i].ov.visible = false;
    lastOv = [];
    map.forEach(([c, o], i) => { const ov = tiles[i].ov; ov.visible = true; ov.material.color.set(c); ov.material.opacity = o; lastOv.push(i); });
  };
  let ghost = null, ghostKey = '';
  W.ghost = (mode, i, ok) => {
    const key = mode && i >= 0 ? mode.t + mode.k + i + ok : '';
    if (key === ghostKey) return;
    ghostKey = key;
    if (ghost) { scene.remove(ghost); ghost = null; }
    if (!key || mode.t === 'clear') return;
    const mat = new T.MeshBasicMaterial({ color: ok ? '#ffffff' : '#ff6b6b', transparent: true, opacity: 0.45, depthWrite: false });
    ghost = mode.t === 'coral' ? new T.Mesh(M.coralGeo(mode.k, i % 3), mat) : M.system(mode.k, 1);
    ghost.traverse(o => { if (o.isMesh) o.material = mat; });
    if (mode.t === 'coral') ghost.scale.setScalar(0.75);
    const p = W.pos(i);
    ghost.position.set(p.x, W.top(i) + 0.02, p.z);
    scene.add(ghost);
  };

  // ---------- particles ----------
  const MAXP = 500;
  const fx = [];
  function makePoints(n, tex, size, blend) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new T.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: blend || T.NormalBlending, sizeAttenuation: true });
    const p = new T.Points(g, m); p.frustumCulled = false; scene.add(p);
    return p;
  }
  const bubbles = [];
  function buildFx() {
    fxPts = makePoints(MAXP, M.tex.soft, 0.22, T.AdditiveBlending);
    bubPts = makePoints(160, M.tex.bubble, 0.16);
    const r = M.rng(11);
    for (let k = 0; k < 160; k++) bubbles.push({ x: (r() - 0.5) * 22, y: BOTTOM + r() * 10, z: (r() - 0.5) * 22, s: 0.4 + r() * 0.8, ph: r() * 6 });
    const c = bubPts.geometry.attributes.color;
    for (let k = 0; k < 160; k++) c.setXYZ(k, 1, 1, 1);
  }
  const _c = new T.Color();
  W.burst = (x, y, z, color, n = 16, spread = 1.4, up = 1.5) => {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      if (fx.length >= MAXP) fx.shift();
      const a = Math.random() * Math.PI * 2, s = Math.random() * spread;
      fx.push({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.4 + Math.random()), vz: Math.sin(a) * s, life: 1, max: 0.8 + Math.random() * 0.8, r: _c.r, g: _c.g, b: _c.b });
    }
  };
  // ambient drifting specks (plankton / spawning)
  W.drift = (color, n) => {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      if (fx.length >= MAXP) fx.shift();
      fx.push({ x: (Math.random() - 0.5) * 14, y: BOTTOM + Math.random() * 1.2, z: (Math.random() - 0.5) * 14, vx: (Math.random() - 0.5) * 0.2, vy: 0.3 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.2, life: 1, max: 4 + Math.random() * 3, r: _c.r, g: _c.g, b: _c.b });
    }
  };
  const zaps = [];
  W.zap = (i, x, z) => {
    const p = W.pos(i), from = new T.Vector3(p.x, W.top(i) + 0.7, p.z), to = new T.Vector3(x, W.top(W.tileAt(x, z)) + 0.1, z);
    const g = new T.BufferGeometry().setFromPoints([from, to]);
    const l = new T.Line(g, new T.LineBasicMaterial({ color: '#7df9ff', transparent: true }));
    scene.add(l); zaps.push({ l, life: 0.35 });
    const sys = tiles[i].kids.sys;
    if (sys) sys.userData.face = Math.atan2(x - p.x, z - p.z);
    W.burst(to.x, to.y, to.z, '#7df9ff', 20, 1, 1);
  };

  // ---------- starfish ----------
  const stars = new Map();
  function syncStars(list, dt) {
    const seen = new Set();
    for (const s of list) {
      seen.add(s.id);
      let m = stars.get(s.id);
      if (!m) {
        m = M.starfish();
        m.userData.pick = { kind: 'star', id: s.id };
        starRoot.add(m); stars.set(s.id, m);
        m.position.set(s.x, BOTTOM, s.z);
      }
      const ti = W.tileAt(s.x, s.z);
      let y = W.top(ti) + 0.02;
      if (s.eat && ti >= 0 && tiles[ti].kids.cor) y += 0.28 * tiles[ti].cs;
      m.position.x = s.x; m.position.z = s.z;
      m.position.y += (y - m.position.y) * Math.min(1, dt * 5);
      m.rotation.y += dt * (s.eat ? 1.4 : 0.4);
      const sc = 1 + Math.sin(clock.t * 4 + s.id) * 0.05;
      m.scale.set(sc, 1, sc);
    }
    for (const [id, m] of stars) if (!seen.has(id)) { W.burst(m.position.x, m.position.y + 0.1, m.position.z, '#ffb703', 14, 1, 1.2); starRoot.remove(m); stars.delete(id); }
  }

  // ---------- mood ----------
  const clear = new T.Color('#1fb3cf'), murky = new T.Color('#4c9eab'), brown = new T.Color('#8a8456'), warm = new T.Color('#3fa6a4');
  const tmpC = new T.Color();
  function mood(dt) {
    const G = CC.G, S = G.S;
    const h = G.health / 100;
    tmpC.copy(murky).lerp(clear, Math.min(1, h * 1.3));
    const heat = Math.max(0, (S.temp - 27) / 4);
    if (heat > 0) tmpC.lerp(warm, heat * 0.5);
    if (S.poll > 0) tmpC.lerp(brown, S.poll * 0.6);
    scene.background.lerp(tmpC, Math.min(1, dt * 2));
    scene.fog.color.copy(scene.background);
    const d = camState.dist * camState.fit;
    const far = d * (1.9 + 0.8 * h) * (1 - S.poll * 0.4);
    scene.fog.far += (far - scene.fog.far) * Math.min(1, dt * 2);
    scene.fog.near = d * (0.45 + 0.25 * h);
    sun.color.setRGB(1, 1 - heat * 0.15, 1 - heat * 0.35);
    hemi.intensity = 0.5 + h * 0.12;
  }

  // ---------- per-frame ----------
  const scaleFor = c => c.st >= 2 ? 1 : [0.3, 0.62, 1][c.st] + ([0.62, 1][c.st] - [0.3, 0.62][c.st]) * c.g;
  const pv = new T.Vector3();
  W.update = (dt, t) => {
    clock.t = t;
    const S = CC.G.S;
    caustic.offset.set(Math.sin(t * 0.13) * 0.4 + t * 0.02, Math.cos(t * 0.11) * 0.4);
    for (let i = 0; i < N * N; i++) {
      const tl = tiles[i], s = S.tiles[i], c = s.c, cor = tl.kids.cor;
      if (cor && c) {
        const target = scaleFor(c);
        tl.cs += (target - tl.cs) * Math.min(1, dt * 3);
        const breathe = 1 + Math.sin(t * 1.6 + tl.phase) * 0.02;
        cor.scale.set(tl.cs * breathe, tl.cs, tl.cs * breathe);
        cor.rotation.z = c.k === 'seafan' ? Math.sin(t * 1.1 + tl.phase) * 0.12 : Math.sin(t * 0.8 + tl.phase) * 0.02;
        const b = Math.max(0, Math.min(1, (c.sx - 0.4) / 0.6));
        const hp = 0.5 + 0.5 * Math.min(1, c.hp / 60);
        cor.material.color.setRGB(hp, hp, hp);
        if (c.k === 'sun') { cor.material.emissive.set(b > 0.1 ? '#ffffff' : '#ff5a00'); cor.material.emissiveIntensity = b > 0.1 ? b * 0.65 : 0.25; }
        else { cor.material.emissive.setRGB(1, 1, 0.96); cor.material.emissiveIntensity = b * 0.65; }
        const ripe = c.st === 2 && !c.bl;
        tl.spark.visible = ripe;
        if (ripe) { tl.spark.position.y = 1.0 + Math.sin(t * 3 + tl.phase) * 0.08; tl.spark.material.rotation = t; }
        const danger = c.bl || c.hp < 35 || (c.ea && S.t - c.ea < 0.6);
        tl.alert.visible = !!danger && (t * 2 % 1) < 0.75;
        if (danger) tl.alert.position.y = 0.95 * tl.cs + 0.45;
      } else { tl.spark.visible = false; tl.alert.visible = false; }
      const sys = tl.kids.sys;
      if (sys && sys.userData.anim) sys.userData.anim(t + tl.phase, dt);
      const db = tl.kids.db;
      if (db) {
        if (db.userData.fall > 0) { db.userData.fall = Math.max(0, db.userData.fall - dt * 2.2); db.position.y = 0.02 + db.userData.fall; db.position.x = Math.sin(db.userData.fall * 1.5) * 0.25; db.rotation.z = Math.sin(db.userData.fall * 2) * 0.5; }
        else db.rotation.z *= 0.9;
      }
      const al = tl.kids.al;
      if (al) al.rotation.y = Math.sin(t + tl.phase) * 0.05;
    }
    for (const k of W.kelp) { k.m.rotation.z = Math.sin(t * 0.9 + k.ph) * 0.12; k.m.rotation.x = Math.cos(t * 0.7 + k.ph) * 0.08; }
    for (const m of W.rays) { m.lookAt(cam.position.x, m.position.y, cam.position.z); m.rotateZ(0.25); m.material.opacity = 0.08 + 0.06 * Math.sin(t * 0.5 + m.userData.ph); }
    syncStars(S.stars, dt);
    // bubbles
    const bp = bubPts.geometry.attributes.position;
    bubbles.forEach((b, k) => {
      b.y += dt * b.s;
      if (b.y > 9) { b.y = BOTTOM; b.x = (Math.random() - 0.5) * 22; b.z = (Math.random() - 0.5) * 22; }
      bp.setXYZ(k, b.x + Math.sin(t * 2 + b.ph) * 0.1, b.y, b.z);
    });
    bp.needsUpdate = true;
    // burst particles
    const fp = fxPts.geometry.attributes.position, fc = fxPts.geometry.attributes.color;
    for (let k = fx.length - 1; k >= 0; k--) {
      const p = fx[k];
      p.life -= dt / p.max;
      if (p.life <= 0) { fx.splice(k, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vx *= 0.96; p.vz *= 0.96; p.vy *= 0.985;
    }
    for (let k = 0; k < MAXP; k++) {
      const p = fx[k];
      if (p) { fp.setXYZ(k, p.x, p.y, p.z); const a = Math.min(1, p.life * 2); fc.setXYZ(k, p.r * a, p.g * a, p.b * a); }
      else { fp.setXYZ(k, 0, -50, 0); }
    }
    fp.needsUpdate = fc.needsUpdate = true;
    for (let k = zaps.length - 1; k >= 0; k--) { const z = zaps[k]; z.life -= dt; z.l.material.opacity = z.life / 0.35; if (z.life <= 0) { scene.remove(z.l); z.l.geometry.dispose(); zaps.splice(k, 1); } }
    mood(dt);
    CC.Life.update(dt, t, S, cam);
    stepCamera(dt);
    R.render(scene, cam);
  };

  W.toScreen = (x, y, z) => {
    pv.set(x, y, z).project(cam);
    const el = R.domElement;
    return { x: (pv.x + 1) / 2 * el.clientWidth, y: (1 - pv.y) / 2 * el.clientHeight, on: pv.z < 1 };
  };
  W.tilePoint = (i, dy = 0.6) => { const p = W.pos(i); return W.toScreen(p.x, W.top(i) + dy, p.z); };

  // ---------- camera & input ----------
  const camState = { az: 0.62, el: 0.88, dist: 15, tx: 0, tz: 0.6, fit: 1, vaz: 0, keys: {} };
  W.cam = camState;
  function stepCamera(dt) {
    const k = camState.keys, sp = dt * 6;
    const fx = Math.sin(camState.az), fz = Math.cos(camState.az);
    if (k.w || k.arrowup) { camState.tx -= fx * sp; camState.tz -= fz * sp; }
    if (k.s || k.arrowdown) { camState.tx += fx * sp; camState.tz += fz * sp; }
    if (k.a || k.arrowleft) { camState.tx -= fz * sp; camState.tz += fx * sp; }
    if (k.d || k.arrowright) { camState.tx += fz * sp; camState.tz -= fx * sp; }
    if (k.q) camState.az -= dt * 1.4;
    if (k.e) camState.az += dt * 1.4;
    camState.tx = Math.max(-7, Math.min(7, camState.tx));
    camState.tz = Math.max(-7, Math.min(7, camState.tz));
    const d = camState.dist * camState.fit;
    cam.position.set(camState.tx + d * Math.cos(camState.el) * Math.sin(camState.az), d * Math.sin(camState.el), camState.tz + d * Math.cos(camState.el) * Math.cos(camState.az));
    cam.lookAt(camState.tx, 0.2, camState.tz);
  }

  const ray = new T.Raycaster(), ndc = new T.Vector2();
  function pick(cx, cy) {
    const rect = R.domElement.getBoundingClientRect();
    ndc.set((cx - rect.left) / rect.width * 2 - 1, -(cy - rect.top) / rect.height * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hits = ray.intersectObjects([starRoot, tileRoot], true);
    for (const h of hits) {
      if (h.object.isSprite) continue;
      let o = h.object;
      while (o && !o.userData.pick) o = o.parent;
      if (o) return Object.assign({}, o.userData.pick, { x: cx, y: cy });
    }
    return null;
  }
  W.pick = pick;

  function initControls(el) {
    const ptrs = new Map();
    let drag = null, pinch = null;
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: camState.dist, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
      } else drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, btn: e.button, pan: e.button === 2 || e.shiftKey, touch: e.pointerType === 'touch' };
    });
    el.addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId);
      if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        camState.dist = Math.max(7, Math.min(32, pinch.dist * pinch.d / Math.max(20, d)));
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        panBy(mx - pinch.mx, my - pinch.my); pinch.mx = mx; pinch.my = my;
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > (drag.touch ? 10 : 5)) drag.moved = true;
        if (drag.moved) {
          if (drag.pan) panBy(dx, dy);
          else { camState.az -= dx * 0.006; camState.el = Math.max(0.38, Math.min(1.35, camState.el + dy * 0.004)); }
          if (W.onHover) W.onHover(null);
        }
        drag.x = e.clientX; drag.y = e.clientY;
        return;
      }
      if (e.pointerType !== 'touch' && W.onHover) W.onHover(pick(e.clientX, e.clientY));
    });
    const end = e => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (drag && !drag.moved && ptrs.size === 0) {
        if (drag.btn === 2) { if (W.onCancel) W.onCancel(); }
        else if (W.onTap) W.onTap(pick(e.clientX, e.clientY));
      }
      if (ptrs.size === 0) drag = null;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
    el.addEventListener('pointerleave', () => { if (W.onHover && !drag) W.onHover(null); });
    el.addEventListener('wheel', e => { e.preventDefault(); camState.dist = Math.max(7, Math.min(32, camState.dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: false });
    window.addEventListener('keydown', e => { if (e.target.closest && e.target.closest('input,textarea')) return; camState.keys[e.key.toLowerCase()] = true; });
    window.addEventListener('keyup', e => { camState.keys[e.key.toLowerCase()] = false; });
    window.addEventListener('blur', () => { camState.keys = {}; });
  }
  function panBy(dx, dy) {
    const s = camState.dist * camState.fit * 0.0016;
    const fx = Math.sin(camState.az), fz = Math.cos(camState.az);
    camState.tx += (-dx * fz - dy * fx) * s;
    camState.tz += (dx * fx - dy * fz) * s;
  }
})();

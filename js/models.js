// Procedural low-poly models: corals, gadgets, critters, decor. Everything is built from
// primitives and merged into single vertex-coloured meshes to keep draw calls low.
(() => {
  const T = THREE;
  const M = CC.M = {};
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const PI = Math.PI;

  M.rng = seed => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // three-step toon ramp
  M.grad = (() => {
    const c = document.createElement('canvas'); c.width = 4; c.height = 1;
    const x = c.getContext('2d');
    [110, 170, 225, 255].forEach((v, i) => { x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 1); });
    const t = new T.CanvasTexture(c);
    t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false;
    return t;
  })();
  M.toon = (color, o) => new T.MeshToonMaterial(Object.assign({ color: new T.Color(color), gradientMap: M.grad }, o || {}));
  M.vmat = o => new T.MeshToonMaterial(Object.assign({ vertexColors: true, gradientMap: M.grad }, o || {}));

  M.mx = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
    new T.Matrix4().compose(V(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), V(sx, sy, sz));

  // merge [{g, m, c}] into one geometry with vertex colours (existing colour attr acts as a shade)
  M.merge = parts => {
    let n = 0;
    const gs = parts.map(p => {
      const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      g.applyMatrix4(p.m);
      n += g.attributes.position.count;
      return g;
    });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
    let o = 0;
    const col = new T.Color();
    gs.forEach((g, gi) => {
      col.set(parts[gi].c);
      const cnt = g.attributes.position.count, ca = g.attributes.color ? g.attributes.color.array : null;
      P.set(g.attributes.position.array, o * 3);
      N.set(g.attributes.normal.array, o * 3);
      for (let i = 0; i < cnt; i++) {
        const k = (o + i) * 3;
        C[k] = col.r * (ca ? ca[i * 3] : 1);
        C[k + 1] = col.g * (ca ? ca[i * 3 + 1] : 1);
        C[k + 2] = col.b * (ca ? ca[i * 3 + 2] : 1);
      }
      o += cnt;
      g.dispose();
    });
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3));
    out.setAttribute('normal', new T.BufferAttribute(N, 3));
    out.setAttribute('color', new T.BufferAttribute(C, 3));
    out.computeBoundingSphere();
    out.computeBoundingBox();
    return out;
  };

  // shared primitives (scaled via matrices)
  const SPH = new T.SphereGeometry(1, 8, 6);
  const SPH2 = new T.SphereGeometry(1, 14, 10);
  const CONE = new T.ConeGeometry(1, 1, 5);
  const up = V(0, 1, 0);

  // cylinder from a to b, bottom radius r0, top radius r1, optional local scale
  M.seg = (a, b, r0, r1, sides = 6, sc) => {
    const d = V().subVectors(b, a), len = d.length();
    d.normalize();
    const q = new T.Quaternion().setFromUnitVectors(up, d);
    const mid = V().addVectors(a, b).multiplyScalar(0.5);
    return { g: new T.CylinderGeometry(r1, r0, len, sides, 1), m: new T.Matrix4().compose(mid, q, sc || V(1, 1, 1)) };
  };
  const sph = (x, y, z, r, c, sy = r, g = SPH) => ({ g, m: M.mx(x, y, z, 0, 0, 0, r, sy, r), c });
  const jitter = (dir, ang, rnd, upBias = 0) => {
    const d = dir.clone();
    const ax = V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(d);
    if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0);
    d.applyAxisAngle(ax.normalize(), ang);
    d.y += upBias;
    return d.normalize();
  };
  const baseRock = rnd => ({ g: new T.DodecahedronGeometry(0.22, 0), m: M.mx(0, 0.02, 0, 0, rnd() * 3, 0, 1.4, 0.35, 1.4), c: '#8d7f9a' });

  // ---------- corals ----------
  const CORAL = {
    brain(rnd) {
      const g = new T.SphereGeometry(0.4, 40, 24, 0, PI * 2, 0, PI * 0.62);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), v = V();
      const s1 = rnd() * 10, s2 = rnd() * 10;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const n = v.clone().normalize();
        const w = Math.sin(14 * n.x + 3 * Math.sin(5 * n.z + s1)) + Math.sin(14 * n.z + 3 * Math.sin(5 * n.x + s2));
        v.setLength(0.4 * (1 + 0.05 * Math.tanh(w * 2)));
        p.setXYZ(i, v.x, v.y, v.z);
        const sh = w > 0 ? 1 : 0.72;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = sh;
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return [baseRock(rnd), { g, m: M.mx(0, 0.1, 0, 0, rnd() * 6, 0, 1, 0.78, 1), c: '#5fd0a4' }];
    },
    staghorn(rnd) {
      const parts = [baseRock(rnd)];
      const br = (p, d, len, r, depth) => {
        const e = p.clone().addScaledVector(d, len);
        parts.push({ ...M.seg(p, e, r, r * 0.78), c: '#ff9a76' });
        if (depth === 0) { parts.push(sph(e.x, e.y, e.z, r * 0.9, '#ffe3d3')); return; }
        parts.push(sph(e.x, e.y, e.z, r * 0.78, '#ff9a76'));
        const k = depth === 2 ? 2 : (rnd() < 0.5 ? 2 : 3);
        for (let i = 0; i < k; i++) br(e, jitter(d, 0.45 + rnd() * 0.35, rnd, 0.25), len * (0.7 + rnd() * 0.15), r * 0.75, depth - 1);
      };
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * PI * 2 + rnd();
        br(V(0, 0.02, 0), V(Math.cos(a) * 0.45, 1, Math.sin(a) * 0.45).normalize(), 0.3, 0.065, 2);
      }
      return parts;
    },
    bubble(rnd) {
      const parts = [baseRock(rnd)];
      for (let i = 0; i < 15; i++) {
        const a = rnd() * PI * 2, e = rnd() * 1.2;
        const d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
        const r = 0.08 + rnd() * 0.07;
        const p = d.multiplyScalar(0.16 + rnd() * 0.1).add(V(0, 0.1, 0));
        parts.push(sph(p.x, p.y, p.z, r, i % 3 ? '#f7f08a' : '#e4f7b8', r * 0.9, SPH2));
      }
      return parts;
    },
    table(rnd) {
      const parts = [baseRock(rnd), { ...M.seg(V(0, 0, 0), V(0, 0.34, 0), 0.1, 0.06, 7), c: '#9c74de' }];
      const plate = (x, y, z, r, c) => {
        const g = new T.CylinderGeometry(r, r * 0.6, 0.07, 26, 1);
        const p = g.attributes.position, s = rnd() * 6;
        for (let i = 0; i < p.count; i++) {
          const px = p.getX(i), pz = p.getZ(i), rr = Math.hypot(px, pz);
          if (rr > r * 0.5) p.setY(i, p.getY(i) + Math.sin(Math.atan2(pz, px) * 5 + s) * 0.035 * rr / r);
        }
        g.computeVertexNormals();
        parts.push({ g, m: M.mx(x, y, z), c });
      };
      plate(0, 0.37, 0, 0.5, '#b48cf2');
      plate(0.18, 0.24, -0.12, 0.26, '#a37ce8');
      for (let i = 0; i < 12; i++) {
        const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 0.42;
        parts.push(sph(Math.cos(a) * r, 0.42, Math.sin(a) * r, 0.03, '#e3d2ff'));
      }
      return parts;
    },
    pillar(rnd) {
      const parts = [baseRock(rnd)];
      const n = 5 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) {
        const a = rnd() * PI * 2, d = i ? 0.1 + rnd() * 0.18 : 0;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.35 + rnd() * 0.6 - d, r = 0.07 + rnd() * 0.04;
        parts.push({ ...M.seg(V(x, 0, z), V(x, h, z), r * 1.1, r, 8), c: '#ffd6a5' });
        parts.push(sph(x, h, z, r, '#fff0d6', r, SPH2));
        for (let k = 0; k < 4; k++) {
          const yy = 0.08 + rnd() * (h - 0.1), aa = rnd() * PI * 2;
          parts.push(sph(x + Math.cos(aa) * r, yy, z + Math.sin(aa) * r, 0.025, '#fff0d6'));
        }
      }
      return parts;
    },
    seafan(rnd) {
      const parts = [baseRock(rnd)];
      const br = (p, a, len, r, depth) => {
        const e = p.clone().add(V(Math.sin(a) * len, Math.cos(a) * len, (rnd() - 0.5) * 0.05));
        parts.push({ ...M.seg(p, e, r, r * 0.85, 5), c: '#ff5fa2' });
        if (!depth) { parts.push(sph(e.x, e.y, e.z, r * 1.3, '#ff9cc8')); return; }
        const sp = 0.28 + rnd() * 0.22;
        br(e, a - sp, len * 0.82, r * 0.8, depth - 1);
        br(e, a + sp, len * 0.82, r * 0.8, depth - 1);
      };
      br(V(0, 0, 0), (rnd() - 0.5) * 0.2, 0.2, 0.04, 4);
      const ry = M.mx(0, 0, 0, 0, rnd() * PI, 0);
      parts.forEach((p, i) => i && p.m.premultiply(ry));
      return parts;
    },
    elkhorn(rnd) {
      const parts = [baseRock(rnd)];
      const flat = V(2.1, 1, 0.5);
      const br = (p, d, len, r, depth) => {
        const e = p.clone().addScaledVector(d, len);
        parts.push({ ...M.seg(p, e, r, r * 0.85, 6, flat), c: '#f2b53a' });
        parts.push({ g: SPH, m: new T.Matrix4().compose(e, new T.Quaternion().setFromUnitVectors(up, d), V(r * 1.9, r, r * 0.6)), c: depth ? '#f2b53a' : '#ffe08a' });
        if (!depth) return;
        for (let i = 0; i < 2; i++) br(e, jitter(d, 0.5 + rnd() * 0.3, rnd, 0.15), len * 0.75, r * 0.8, depth - 1);
      };
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * PI * 2 + rnd();
        br(V(0, 0.04, 0), V(Math.cos(a), 0.9, Math.sin(a)).normalize(), 0.28, 0.075, 2);
      }
      return parts;
    },
    sun(rnd) {
      const parts = [baseRock(rnd)];
      for (let i = 0; i < 11; i++) {
        const a = rnd() * PI * 2, d = Math.sqrt(rnd()) * 0.27;
        const x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.12 + rnd() * 0.22, r = 0.05 + rnd() * 0.025;
        const top = V(x * 1.25, h, z * 1.25);
        parts.push({ ...M.seg(V(x, 0, z), top, r, r, 8), c: '#ff7b29' });
        parts.push(sph(top.x, top.y, top.z, r * 1.05, '#ffd23f', r * 0.5));
        for (let k = 0; k < 6; k++) {
          const b = k / 6 * PI * 2;
          parts.push({ g: CONE, m: M.mx(top.x + Math.cos(b) * r, top.y + 0.03, top.z + Math.sin(b) * r, Math.sin(b) * 0.7, 0, -Math.cos(b) * 0.7, 0.014, 0.07, 0.014), c: '#ffe066' });
        }
      }
      return parts;
    },
  };
  const coralCache = {};
  M.coralGeo = (id, v = 0) => coralCache[id + v] || (coralCache[id + v] = M.merge(CORAL[id](M.rng(17 + v * 101 + id.length * 7))));
  M.coralMat = id => M.vmat(id === 'sun' ? { emissive: new T.Color('#ff5a00'), emissiveIntensity: 0.25 } : {});

  // ---------- gadgets ----------
  const glow = c => new T.MeshBasicMaterial({ color: c });
  M.system = (id, lv = 1) => {
    const grp = new T.Group(), P = [];
    let anim = null;
    const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); grp.add(m); return m; };
    if (id === 'solar') {
      P.push({ ...M.seg(V(0, 0, 0), V(0, 0.16, 0), 0.38, 0.3, 10), c: '#7b8a99' });
      P.push({ ...M.seg(V(0, 0.1, 0), V(0, 2.2, 0), 0.04, 0.04, 6), c: '#e8eef5' });
      P.push({ ...M.seg(V(0.04, 0.1, 0), V(0.04, 2.2, 0), 0.015, 0.015, 4), c: '#ffd166' });
      const top = new T.Group(); top.position.y = 2.25; grp.add(top);
      const tp = M.merge([
        { g: new T.TorusGeometry(0.28, 0.08, 8, 18), m: M.mx(0, 0, 0, PI / 2), c: '#ff6b6b' },
        { g: new T.BoxGeometry(1.1, 0.05, 0.75), m: M.mx(0, 0.18, 0, -0.3), c: '#f1f5f9' },
        { g: new T.BoxGeometry(1.0, 0.06, 0.66), m: M.mx(0, 0.2, 0, -0.3), c: '#2a5bd7' },
        { g: new T.BoxGeometry(0.02, 0.07, 0.66), m: M.mx(0, 0.2, 0, -0.3), c: '#9cc3ff' },
        { g: new T.BoxGeometry(1.0, 0.07, 0.02), m: M.mx(0, 0.2, 0, -0.3), c: '#9cc3ff' },
      ]);
      const tm = new T.Mesh(tp, M.vmat()); top.add(tm);
      anim = (t) => { top.position.y = 2.25 + Math.sin(t * 1.3) * 0.06; top.rotation.z = Math.sin(t * 0.9) * 0.05; };
    } else if (id === 'sensor') {
      for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; P.push({ ...M.seg(V(Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28), V(0, 0.38, 0), 0.025, 0.025, 5), c: '#5d6b78' }); }
      P.push({ ...M.seg(V(0, 0.36, 0), V(0, 0.66, 0), 0.14, 0.14, 12), c: '#ffd23f' });
      P.push(sph(0, 0.66, 0, 0.14, '#ffd23f', 0.1, SPH2), sph(0, 0.36, 0, 0.14, '#ffd23f', 0.08, SPH2));
      P.push({ g: new T.TorusGeometry(0.145, 0.025, 6, 16), m: M.mx(0, 0.5, 0, PI / 2), c: '#2b2d42' });
      P.push({ ...M.seg(V(0, 0.7, 0), V(0, 1.0, 0), 0.012, 0.012, 4), c: '#2b2d42' });
      const light = add(new T.SphereGeometry(0.05, 10, 8), glow('#7dff9b'), 0, 1.03, 0);
      const ring = add(new T.TorusGeometry(0.3, 0.014, 6, 30), glow('#7df9ff'), 0, 0.52, 0);
      ring.rotation.x = PI / 2;
      anim = (t) => { light.visible = (t % 1.2) < 0.7; ring.rotation.y = t * 1.2; ring.rotation.x = PI / 2 + Math.sin(t * 2) * 0.25; ring.position.y = 0.52 + Math.sin(t * 1.5) * 0.08; };
    } else if (id === 'filter') {
      P.push({ g: new T.DodecahedronGeometry(0.3, 0), m: M.mx(0, 0.08, 0, 0, 0.4, 0, 1.3, 0.5, 1.1), c: '#8a7f8f' });
      const urchin = (x, y, z) => {
        P.push(sph(x, y, z, 0.09, '#5b2a86', 0.09, SPH2));
        for (let k = 0; k < 16; k++) {
          const a = k * 2.4, e = (k / 16) * PI - PI / 2;
          const d = V(Math.cos(a) * Math.cos(e), Math.sin(e) * 0.8 + 0.3, Math.sin(a) * Math.cos(e)).normalize();
          P.push({ ...M.seg(V(x, y, z).addScaledVector(d, 0.07), V(x, y, z).addScaledVector(d, 0.2), 0.012, 0.002, 3), c: '#3d1a5e' });
        }
      };
      urchin(-0.12, 0.25, 0.1); urchin(0.2, 0.2, 0.12);
      [[0.05, -0.15, 0.38], [-0.22, -0.08, 0.28], [0.25, -0.18, 0.22]].forEach(([x, z, h]) => {
        P.push({ ...M.seg(V(x, 0.1, z), V(x, 0.1 + h, z), 0.07, 0.06, 9), c: '#ffcf33' });
        P.push({ ...M.seg(V(x, 0.1 + h - 0.02, z), V(x, 0.1 + h + 0.005, z), 0.045, 0.045, 9), c: '#7a5200' });
      });
    } else if (id === 'guard') {
      P.push({ ...M.seg(V(0, 0, 0), V(0, 0.1, 0), 0.3, 0.24, 12), c: '#5d6b78' });
      P.push({ g: new T.TorusGeometry(0.2, 0.025, 6, 16), m: M.mx(0, 0.11, 0, PI / 2), c: '#7df9ff' });
      const bot = new T.Group(); bot.position.y = 0.6; grp.add(bot);
      const bg = M.merge([
        sph(0, 0, 0, 0.22, '#e9f5f7', 0.19, SPH2),
        sph(0, 0.02, 0.1, 0.15, '#22303c', 0.1, SPH2),
        { g: new T.BoxGeometry(0.2, 0.04, 0.12), m: M.mx(0.24, 0, 0, 0, 0, -0.3), c: '#ff8c42' },
        { g: new T.BoxGeometry(0.2, 0.04, 0.12), m: M.mx(-0.24, 0, 0, 0, 0, 0.3), c: '#ff8c42' },
        { ...M.seg(V(0, 0.17, 0), V(0, 0.28, 0), 0.02, 0.02, 5), c: '#5d6b78' },
      ]);
      bot.add(new T.Mesh(bg, M.vmat()));
      const eye = new T.Mesh(new T.SphereGeometry(0.055, 10, 8), glow('#7df9ff')); eye.position.set(0, 0.03, 0.2); bot.add(eye);
      const prop = new T.Mesh(new T.BoxGeometry(0.5, 0.015, 0.06), M.toon('#ff8c42')); prop.position.y = 0.29; bot.add(prop);
      grp.userData.bot = bot;
      anim = (t, dt) => { bot.position.y = 0.6 + Math.sin(t * 2.2) * 0.07; prop.rotation.y += dt * 18; const f = grp.userData.face; if (f != null) bot.rotation.y += (f - bot.rotation.y) * Math.min(1, dt * 6); else bot.rotation.y += dt * 0.6; };
    } else if (id === 'chill') {
      P.push({ ...M.seg(V(0, 0, 0), V(0, 0.55, 0), 0.25, 0.22, 14), c: '#e3f2fd' });
      P.push({ g: new T.TorusGeometry(0.235, 0.03, 6, 18), m: M.mx(0, 0.18, 0, PI / 2), c: '#4fc3f7' });
      P.push({ g: new T.TorusGeometry(0.225, 0.03, 6, 18), m: M.mx(0, 0.36, 0, PI / 2), c: '#4fc3f7' });
      P.push({ ...M.seg(V(0, 0.55, 0), V(0, 0.6, 0), 0.25, 0.25, 14), c: '#90a4ae' });
      const fan = new T.Group(); fan.position.y = 0.63; grp.add(fan);
      const fg = M.merge([0, 1, 2, 3].map(k => ({ g: new T.BoxGeometry(0.36, 0.02, 0.09), m: M.mx(Math.cos(k * PI / 2) * 0.12, 0, Math.sin(k * PI / 2) * 0.12, 0.3, -k * PI / 2, 0), c: '#4fc3f7' })).concat([sph(0, 0.02, 0, 0.05, '#ffffff')]));
      fan.add(new T.Mesh(fg, M.vmat()));
      const halo = add(new T.TorusGeometry(0.45, 0.02, 6, 32), new T.MeshBasicMaterial({ color: '#bdf2ff', transparent: true, opacity: 0.6 }), 0, 0.05, 0);
      halo.rotation.x = PI / 2;
      anim = (t, dt) => { fan.rotation.y += dt * 9; const s = 1 + (t * 0.6 % 1) * 0.8; halo.scale.set(s, s, s); halo.material.opacity = 0.7 * (1 - (t * 0.6 % 1)); };
    } else if (id === 'feeder') {
      P.push({ ...M.seg(V(0, 0, 0), V(0, 0.42, 0), 0.2, 0.2, 14), c: '#3bb39a' });
      P.push({ g: new T.TorusGeometry(0.205, 0.025, 6, 18), m: M.mx(0, 0.1, 0, PI / 2), c: '#2a7f6e' });
      P.push({ g: new T.TorusGeometry(0.205, 0.025, 6, 18), m: M.mx(0, 0.32, 0, PI / 2), c: '#2a7f6e' });
      P.push({ ...M.seg(V(0, 0.42, 0), V(0, 0.62, 0), 0.06, 0.22, 14), c: '#f4f1de' });
      P.push({ ...M.seg(V(0.15, 0.25, 0.12), V(0.3, 0.2, 0.25), 0.03, 0.03, 6), c: '#f4f1de' });
      const drops = [0, 1, 2].map(k => add(new T.SphereGeometry(0.035, 8, 6), glow('#b8ff6a')));
      anim = (t) => drops.forEach((d, k) => { const p = (t * 0.7 + k / 3) % 1; d.position.set(0.3 + Math.sin(k * 3 + t) * 0.05, 0.2 - p * 0.15 + p * 0.9, 0.25); d.scale.setScalar(1 - p * 0.6); });
    } else if (id === 'biorock') {
      for (let k = 0; k < 3; k++) P.push({ g: new T.TorusGeometry(0.4, 0.018, 5, 22, PI), m: M.mx(0, 0, 0, 0, k * PI / 3, 0), c: '#8d99ae' });
      P.push({ g: new T.TorusGeometry(0.4, 0.018, 5, 24), m: M.mx(0, 0.02, 0, PI / 2), c: '#8d99ae' });
      const r = M.rng(5);
      for (let i = 0; i < 16; i++) {
        const a = r() * PI, k = Math.floor(r() * 3) * PI / 3;
        const p = V(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0).applyAxisAngle(up, k);
        P.push(sph(p.x, p.y, p.z, 0.03 + r() * 0.03, r() < 0.5 ? '#f4a261' : '#e9c46a'));
      }
      const sparks = [0, 1, 2, 3].map(() => add(new T.SphereGeometry(0.03, 6, 5), glow('#7df9ff')));
      anim = (t) => sparks.forEach((s, k) => { const a = t * 0.8 + k * 1.7; s.position.set(Math.cos(a) * 0.4 * Math.cos(k), Math.abs(Math.sin(a)) * 0.4, Math.cos(a) * 0.4 * Math.sin(k)); s.visible = ((t * 3 + k) % 1) < 0.6; });
    }
    if (P.length) grp.add(new T.Mesh(M.merge(P), M.vmat()));
    grp.userData.anim = anim;
    grp.scale.setScalar(1 + (lv - 1) * 0.12);
    return grp;
  };

  // ---------- critters ----------
  // body: nose points +z. o: {len, h, w, color, belly, fin, tail, bands:[[z,halfw,color]]}
  M.fish = o => {
    const body = new T.SphereGeometry(1, 14, 10);
    const p = body.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), y = p.getY(i);
      c.set(o.color);
      if (o.belly && y < -0.35) c.set(o.belly);
      if (o.bands) for (const b of o.bands) if (Math.abs(z - b[0]) < b[1]) c.set(b[2]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    body.setAttribute('color', new T.BufferAttribute(col, 3));
    const L = o.len, H = o.h, Wd = o.w;
    const geo = M.merge([
      { g: body, m: M.mx(0, 0, 0, 0, 0, 0, Wd, H, L / 2), c: '#ffffff' },
      sph(Wd * 0.7, H * 0.25, L * 0.3, H * 0.2, '#ffffff'), sph(-Wd * 0.7, H * 0.25, L * 0.3, H * 0.2, '#ffffff'),
      sph(Wd * 0.82, H * 0.25, L * 0.33, H * 0.11, '#111111'), sph(-Wd * 0.82, H * 0.25, L * 0.33, H * 0.11, '#111111'),
      { g: CONE, m: M.mx(0, H * 0.85, -L * 0.05, -0.5, 0, 0, Wd * 0.2, H * 0.8, L * 0.35), c: o.fin || o.color },
    ]);
    const grp = new T.Group();
    grp.add(new T.Mesh(geo, M.vmat()));
    const tail = new T.Group(); tail.position.z = -L * 0.45; grp.add(tail);
    const tg = M.merge([{ g: CONE, m: M.mx(0, 0, -L * 0.18, -PI / 2, 0, 0, H * 0.75, L * 0.4, H * 0.75), c: o.tail || o.color }]);
    const tm = new T.Mesh(tg, M.vmat()); tm.scale.x = 0.18; tail.add(tm);
    grp.userData.tail = tail;
    return grp;
  };

  M.turtle = () => {
    const shellG = new T.SphereGeometry(1, 16, 10, 0, PI * 2, 0, PI / 2);
    const p = shellG.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const v = Math.sin(p.getX(i) * 9) * Math.sin(p.getZ(i) * 9) > 0.2 ? 0.75 : 1; col.set([v, v, v], i * 3); }
    shellG.setAttribute('color', new T.BufferAttribute(col, 3));
    const grp = new T.Group();
    grp.add(new T.Mesh(M.merge([
      { g: shellG, m: M.mx(0, 0, 0, 0, 0, 0, 0.5, 0.32, 0.62), c: '#6aa84f' },
      sph(0, -0.02, 0, 0.48, '#f2e3b3', 0.1, SPH2),
      sph(0, 0.02, 0.68, 0.16, '#a7c97a', 0.13, SPH2),
      sph(0.08, 0.07, 0.8, 0.03, '#111111'), sph(-0.08, 0.07, 0.8, 0.03, '#111111'),
    ]), M.vmat()));
    const flips = [];
    [[1, 0.3, 1.2], [-1, 0.3, 1.2], [1, -0.4, 0.6], [-1, -0.4, 0.6]].forEach(([sx, z, s]) => {
      const piv = new T.Group(); piv.position.set(sx * 0.4, 0, z); grp.add(piv);
      const m = new T.Mesh(SPH, M.toon('#a7c97a')); m.scale.set(0.3 * s, 0.04, 0.12 * s); m.position.x = sx * 0.25 * s; piv.add(m);
      piv.userData.s = sx; flips.push(piv);
    });
    grp.userData.flips = flips;
    return grp;
  };

  M.manta = () => {
    const grp = new T.Group();
    grp.add(new T.Mesh(M.merge([
      sph(0, 0, 0.05, 0.32, '#2f3e5c', 0.1, SPH2),
      sph(0, -0.03, 0.05, 0.3, '#eef2f7', 0.07, SPH2),
      { ...M.seg(V(0, 0, -0.25), V(0, 0, -1.4), 0.03, 0.004, 4), c: '#2f3e5c' },
      { g: CONE, m: M.mx(0.13, 0, 0.42, PI / 2, 0, 0, 0.05, 0.22, 0.03), c: '#2f3e5c' },
      { g: CONE, m: M.mx(-0.13, 0, 0.42, PI / 2, 0, 0, 0.05, 0.22, 0.03), c: '#2f3e5c' },
    ]), M.vmat()));
    const sh = new T.Shape();
    sh.moveTo(0, 0.38); sh.quadraticCurveTo(0.55, 0.3, 1.15, -0.1); sh.quadraticCurveTo(0.5, -0.12, 0, -0.32); sh.lineTo(0, 0.38);
    const wg = new T.ShapeGeometry(sh, 8).rotateX(-PI / 2);
    const wm = M.toon('#2f3e5c', { side: T.DoubleSide });
    const wings = [1, -1].map(s => {
      const piv = new T.Group(); piv.position.x = s * 0.22; grp.add(piv);
      const m = new T.Mesh(wg, wm); m.scale.x = s; m.position.z = 0.05;
      piv.add(m); piv.userData.s = s; return piv;
    });
    grp.userData.wings = wings;
    return grp;
  };

  M.jelly = color => {
    const grp = new T.Group();
    const mat = new T.MeshToonMaterial({ color, gradientMap: M.grad, transparent: true, opacity: 0.7, emissive: new T.Color(color), emissiveIntensity: 0.35 });
    const bell = new T.Mesh(new T.SphereGeometry(0.22, 14, 8, 0, PI * 2, 0, PI / 2), mat); grp.add(bell);
    const tent = M.merge([0, 1, 2, 3, 4, 5].map(k => { const a = k / 6 * PI * 2; return { ...M.seg(V(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12), V(Math.cos(a) * 0.08, -0.55 - (k % 2) * 0.15, Math.sin(a) * 0.08), 0.012, 0.004, 3), c: color }; }));
    const tm = new T.Mesh(tent, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6 }));
    grp.add(tm);
    grp.userData.bell = bell;
    return grp;
  };

  M.starfish = () => {
    const P = [sph(0, 0.04, 0, 0.11, '#d62828', 0.05)];
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * PI * 2;
      P.push({ g: CONE, m: M.mx(Math.cos(a) * 0.15, 0.03, Math.sin(a) * 0.15, 0, 0, 0, 1, 1, 1).multiply(new T.Matrix4().makeRotationY(-a)).multiply(new T.Matrix4().makeRotationZ(-PI / 2)).multiply(new T.Matrix4().makeScale(0.07, 0.3, 0.035)), c: '#e63946' });
      for (let s = 0; s < 3; s++) { const d = 0.07 + s * 0.07; P.push({ g: CONE, m: M.mx(Math.cos(a) * d, 0.07, Math.sin(a) * d, 0, 0, 0, 0.012, 0.06, 0.012), c: '#ffb703' }); }
    }
    const grp = new T.Group();
    grp.add(new T.Mesh(M.merge(P), M.vmat()));
    const hit = new T.Mesh(new T.SphereGeometry(0.38, 6, 4), new T.MeshBasicMaterial()); hit.visible = false; grp.add(hit);
    return grp;
  };

  M.debris = rnd => {
    const grp = new T.Group();
    if (rnd() < 0.5) {
      const g = new T.IcosahedronGeometry(0.2, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + rnd() * 0.5), p.getY(i) * (0.5 + rnd() * 0.4), p.getZ(i) * (0.8 + rnd() * 0.5));
      g.computeVertexNormals();
      grp.add(new T.Mesh(g, new T.MeshToonMaterial({ color: '#f1f5f9', gradientMap: M.grad, transparent: true, opacity: 0.85 })));
    } else {
      const b = new T.Mesh(M.merge([
        { ...M.seg(V(-0.2, 0, 0), V(0.14, 0, 0), 0.08, 0.08, 10), c: '#7fd1ae' },
        { ...M.seg(V(0.14, 0, 0), V(0.24, 0, 0), 0.08, 0.035, 10), c: '#7fd1ae' },
        { ...M.seg(V(0.24, 0, 0), V(0.3, 0, 0), 0.04, 0.04, 8), c: '#e63946' },
      ]), M.vmat({ transparent: true, opacity: 0.85 }));
      b.rotation.y = rnd() * PI; b.position.y = 0.05; grp.add(b);
    }
    return grp;
  };

  // ---------- decor ----------
  M.rock = (rnd, s = 1, color = '#9a8fb0') => {
    const g = new T.IcosahedronGeometry(0.4, 0), p = g.attributes.position;
    const j = 0.6 + rnd() * 0.3;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (j + rnd() * 0.15), p.getY(i) * (0.55 + rnd() * 0.15), p.getZ(i) * (j + rnd() * 0.15));
    g.computeVertexNormals();
    const m = new T.Mesh(g, M.toon(color, { flatShading: true }));
    m.scale.setScalar(s); m.rotation.y = rnd() * 6;
    return m;
  };
  M.rubbleGeo = (() => {
    const r = M.rng(3), P = [];
    for (let i = 0; i < 9; i++) P.push({ g: new T.DodecahedronGeometry(0.09 + r() * 0.07, 0), m: M.mx((r() - 0.5) * 0.7, 0.03, (r() - 0.5) * 0.7, r() * 3, r() * 3, 0, 1, 0.6, 1), c: r() < 0.5 ? '#a39e93' : '#c9c1b1' });
    for (let i = 0; i < 4; i++) { const a = r() * 6; P.push({ ...M.seg(V((r() - 0.5) * 0.6, 0.03, (r() - 0.5) * 0.6), V(0, 0.03, 0).add(V(Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25)), 0.03, 0.02, 5), c: '#e8e3d9' }); }
    return M.merge(P);
  })();
  M.algaeGeo = (() => {
    const r = M.rng(9), P = [];
    for (let i = 0; i < 26; i++) P.push({ g: CONE, m: M.mx((r() - 0.5) * 0.8, 0.06, (r() - 0.5) * 0.8, (r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6, 0.05, 0.12 + r() * 0.12, 0.05), c: r() < 0.5 ? '#6abf3a' : '#8bd450' });
    return M.merge(P);
  })();

  // ---------- canvas textures ----------
  const canvasTex = (s, draw) => { const c = document.createElement('canvas'); c.width = c.height = s; draw(c.getContext('2d'), s); return new T.CanvasTexture(c); };
  M.tex = {
    soft: canvasTex(64, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }),
    bubble: canvasTex(64, (x, s) => { x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 4; x.beginPath(); x.arc(s / 2, s / 2, s / 2 - 6, 0, PI * 2); x.stroke(); x.fillStyle = 'rgba(255,255,255,.35)'; x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(s * 0.38, s * 0.36, 5, 0, PI * 2); x.fill(); }),
    spark: canvasTex(64, (x, s) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(0.3, 'rgba(255,230,120,.8)'); g.addColorStop(1, 'rgba(255,220,80,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); x.fillStyle = '#fffbe0'; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2, r = i % 2 ? 7 : 30; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.fill(); }),
    alert: canvasTex(64, (x) => { x.fillStyle = '#ff4d4d'; x.beginPath(); x.arc(32, 32, 26, 0, PI * 2); x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#fff'; x.fillRect(28, 15, 8, 22); x.fillRect(28, 42, 8, 8); }),
    ray: canvasTex(64, (x, s) => { const g = x.createLinearGradient(0, 0, 0, s); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); const h = x.createLinearGradient(0, 0, s, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-out'; x.fillStyle = h; x.fillRect(0, 0, s, s); }),
    decal: c => canvasTex(64, (x, s) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, c[0]); g.addColorStop(0.6, c[1]); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }),
  };
  // tileable Worley caustics
  M.tex.caustic = (() => {
    const s = 128, c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'), img = x.createImageData(s, s), r = M.rng(7), pts = [];
    for (let i = 0; i < 12; i++) pts.push([r() * s, r() * s]);
    for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) {
      let d1 = 1e9, d2 = 1e9;
      for (const p of pts) for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const dx = xx - p[0] - ox * s, dy = yy - p[1] - oy * s, d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      const e = Math.sqrt(d2) - Math.sqrt(d1), v = Math.max(0, 1 - e / 3.5), b = v * v * 255, k = (yy * s + xx) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = b; img.data[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  })();
})();

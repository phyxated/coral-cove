// Ambient sea life: fish schools, reef fish, turtle, manta, jellyfish. More arrive as the reef heals.
(() => {
  const T = THREE, M = CC.M;
  const L = CC.Life = {};
  const SPECIES = {
    clown: { len: 0.34, h: 0.12, w: 0.07, color: '#ff7a1a', fin: '#ff7a1a', tail: '#ff7a1a', bands: [[0.55, 0.12, '#ffffff'], [0, 0.14, '#ffffff'], [-0.62, 0.1, '#ffffff']], speed: 0.9, home: 1 },
    tang: { len: 0.46, h: 0.17, w: 0.06, color: '#2f6bff', belly: '#3d7bff', fin: '#1d3fa8', tail: '#ffd23f', speed: 1.3 },
    yellow: { len: 0.38, h: 0.2, w: 0.05, color: '#ffd93b', fin: '#ffe680', tail: '#ffd93b', speed: 1.1 },
    parrot: { len: 0.62, h: 0.2, w: 0.1, color: '#2ed3b7', belly: '#9cf2de', fin: '#ff8fc7', tail: '#ff8fc7', speed: 1.2 },
    angel: { len: 0.4, h: 0.26, w: 0.05, color: '#7d5cff', fin: '#ffd23f', tail: '#ffd23f', bands: [[0.25, 0.08, '#ffd23f'], [-0.2, 0.08, '#ffd23f']], speed: 0.9 },
    silver: { len: 0.24, h: 0.07, w: 0.05, color: '#bfe3f0', belly: '#ffffff', fin: '#8cc4dc', tail: '#8cc4dc', speed: 1.9 },
  };
  const fish = [];
  let turtle, manta, jellies = [], scene;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const rand = (a, b) => a + Math.random() * (b - a);
  const reefPoint = (out) => (out || V()).set(rand(-7, 7), rand(0.9, 3.6), rand(-7, 7));

  function makeFish(kind, leader, offset) {
    const o = SPECIES[kind];
    const g = M.fish(o);
    g.visible = false;
    scene.add(g);
    const f = { g, kind, o, vel: V(0, 0, 0.5), target: reefPoint(), leader, offset, ph: Math.random() * 6, speed: o.speed * rand(0.85, 1.15), on: false };
    fish.push(f);
    return f;
  }

  L.init = s => {
    scene = s;
    // order matters: earlier fish appear first as the reef heals
    const plan = ['school', 'clown', 'clown', 'yellow', 'tang', 'school', 'clown', 'angel', 'parrot', 'yellow', 'tang', 'school', 'parrot', 'angel', 'clown', 'tang', 'school', 'yellow', 'parrot', 'angel'];
    L.groups = plan.map(k => {
      if (k !== 'school') return [makeFish(k)];
      const lead = makeFish('silver');
      const g = [lead];
      for (let n = 0; n < 9; n++) g.push(makeFish('silver', lead, V(rand(-0.7, 0.7), rand(-0.35, 0.35), rand(-0.9, 0.2))));
      return g;
    });
    turtle = M.turtle(); turtle.visible = false; scene.add(turtle);
    turtle.userData.a = 0;
    manta = M.manta(); manta.visible = false; scene.add(manta);
    manta.userData.a = 2;
    ['#ff9ad5', '#c7a4ff', '#9ae6ff'].forEach((c, k) => {
      const j = M.jelly(c);
      j.position.set(rand(-9, 9), rand(3, 6), rand(-9, 9));
      j.userData.ph = k * 2;
      scene.add(j); jellies.push(j);
    });
  };

  const tmp = V(), look = V();
  L.update = (dt, t, S, cam) => {
    const h = CC.G.health;
    const active = Math.min(L.groups.length, 2 + Math.floor(h / 5.5));
    const coralTiles = [];
    S.tiles.forEach((tl, i) => tl.c && coralTiles.push(i));
    L.groups.forEach((grp, gi) => {
      const want = gi < active;
      for (const f of grp) {
        if (want && !f.on) {
          f.on = true;
          // arrive from the side away from the camera
          const a = Math.atan2(cam.position.x, cam.position.z) + Math.PI + rand(-1, 1);
          f.g.position.set(Math.sin(a) * 18, rand(1, 4), Math.cos(a) * 18);
          if (f.leader) f.g.position.add(f.offset);
          f.g.visible = true;
          f.target = reefPoint();
        }
        if (!f.on) continue;
        if (!want && !f.leaving) { f.leaving = true; f.target.set(Math.sin(gi) * 30, 3, Math.cos(gi) * 30); }
        if (want) f.leaving = false;
        let goal;
        if (f.leader) { goal = tmp.copy(f.leader.g.position).add(f.offset); }
        else {
          if (f.g.position.distanceTo(f.target) < 0.6 && !f.leaving) {
            if (f.o.home && coralTiles.length) {
              const i = coralTiles[Math.floor(Math.random() * coralTiles.length)], p = CC.W.pos(i);
              f.target.set(p.x + rand(-0.4, 0.4), CC.W.top(i) + rand(0.4, 1.0), p.z + rand(-0.4, 0.4));
            } else reefPoint(f.target);
          }
          goal = f.target;
        }
        tmp.copy(goal).sub(f.g.position);
        const d = tmp.length();
        const sp = f.leader ? Math.min(f.speed * 1.6, d * 2.5) : f.speed;
        if (d > 1e-3) tmp.multiplyScalar(sp / d);
        f.vel.lerp(tmp, Math.min(1, dt * (f.leader ? 3 : 1.4)));
        f.g.position.addScaledVector(f.vel, dt);
        if (f.vel.lengthSq() > 1e-4) { look.copy(f.g.position).add(f.vel); f.g.lookAt(look); }
        const wig = 8 + f.vel.length() * 6;
        f.g.userData.tail.rotation.y = Math.sin(t * wig + f.ph) * 0.5;
        if (f.leaving && f.g.position.length() > 24) { f.on = false; f.g.visible = false; f.leaving = false; }
      }
    });
    // turtle glides in from "Budding" upward
    swim(turtle, h >= 35, dt, t, 0.18, 7, 3.2, () => turtle.userData.flips.forEach((p, k) => { p.rotation.z = p.userData.s * Math.sin(t * 2 + (k > 1 ? 1 : 0)) * 0.5; }));
    swim(manta, h >= 75, dt, t, 0.12, 10, 4.6, () => manta.userData.wings.forEach(p => { p.rotation.z = p.userData.s * Math.sin(t * 1.6) * 0.45; }));
    jellies.forEach((j, k) => {
      const ph = t * 0.9 + j.userData.ph;
      j.position.y += Math.max(0, Math.sin(ph)) * dt * 0.35 - dt * 0.12;
      if (j.position.y < 2.2) j.position.y = 6.5;
      j.position.x += Math.sin(t * 0.1 + k) * dt * 0.1;
      const s = 1 + Math.sin(ph) * 0.12;
      j.userData.bell.scale.set(s, 1 / s, s);
    });
  };

  function swim(o, want, dt, t, w, r, y, flap) {
    if (want && !o.visible) { o.visible = true; o.userData.a = Math.random() * 6; }
    if (!o.visible) return;
    o.userData.a += dt * w;
    const a = o.userData.a, rr = want ? r : r + (o.userData.out = (o.userData.out || 0) + dt * 2);
    const x = Math.sin(a) * rr, z = Math.cos(a * 0.8) * rr * 0.7, yy = y + Math.sin(a * 1.7) * 0.6;
    look.set(x, yy, z);
    o.lookAt(look);
    o.position.copy(look);
    if (!want && rr > r + 20) { o.visible = false; o.userData.out = 0; }
    if (want) o.userData.out = 0;
    flap();
  }
})();

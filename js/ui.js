// DOM interface: HUD, build tray, inspector, missions, banners, toasts and sound.
(() => {
  const UI = CC.UI = {};
  const $ = id => document.getElementById(id);
  const G = CC.G;
  let lastStage = -1;
  let zapN = 0, zapT = 0;
  let ready = false, mode = null, sel = -1, tab = 'corals', sensorView = false, hover = null, thumbs = {}, hudT = 0, ovT = 0;

  const ICON = {
    shell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.3 3 2.8 7.6 3 12.2c.1 1.4.6 2.6 1.3 3.6L9.2 21h5.6l4.9-5.2c.7-1 1.2-2.2 1.3-3.6C21.2 7.6 17.7 3 12 3z" fill="#ffb4a2"/><path d="M12 4.5V20M8.6 5.6 10.6 20M15.4 5.6 13.4 20M5.4 8.6 9.6 20M18.6 8.6 14.4 20" stroke="#e0705f" stroke-width="1.3" fill="none" stroke-linecap="round"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4 14h7l-1.5 8L20 10h-7z" fill="#ffd166" stroke="#d99a00" stroke-width="1.2" stroke-linejoin="round"/></svg>',
    temp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z" fill="#fff" stroke="#0f3b4c" stroke-width="1.5"/><circle cx="12" cy="17" r="2.2" fill="#ff6b6b"/><path d="M12 9v7" stroke="#ff6b6b" stroke-width="2"/></svg>',
    drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" fill="#7ad7f0" stroke="#0f3b4c" stroke-width="1.5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2" fill="#0f3b4c"/><path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="#0f3b4c" stroke-width="2.2" fill="none"/></svg>',
  };
  UI.ICON = ICON;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => s >= 60 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : `${Math.ceil(s)}s`;
  const zoneShort = z => z < 0 ? 'Any depth' : CC.ZONES[z];

  // ---------- sound ----------
  let ac = null;
  function tone(f, d, type = 'sine', vol = 0.12, slide = 0, delay = 0) {
    if (!G.S.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const t0 = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t0 + d);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + d);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0 + d + 0.05);
    } catch (e) { }
  }
  const SND = {
    plant: () => { tone(320, 0.12, 'sine', 0.14, 1.8); tone(640, 0.1, 'triangle', 0.06, 1.3, 0.06); },
    harvest: () => { tone(660, 0.12, 'triangle', 0.12); tone(990, 0.18, 'triangle', 0.12, 1, 0.08); },
    coin: () => tone(880, 0.12, 'square', 0.04, 1.5),
    build: () => { tone(200, 0.15, 'square', 0.06, 1.5); tone(400, 0.2, 'triangle', 0.1, 1, 0.1); },
    no: () => tone(180, 0.18, 'sawtooth', 0.05, 0.7),
    bad: () => { tone(300, 0.3, 'sawtooth', 0.05, 0.6); tone(220, 0.4, 'sine', 0.1, 0.7, 0.15); },
    good: () => [523, 659, 784].forEach((f, k) => tone(f, 0.25, 'triangle', 0.09, 1, k * 0.09)),
    mission: () => [523, 659, 784, 1046].forEach((f, k) => tone(f, 0.35, 'triangle', 0.1, 1, k * 0.1)),
    ding: () => tone(1320, 0.2, 'sine', 0.05),
    zap: () => tone(1200, 0.15, 'sawtooth', 0.04, 0.3),
  };
  let dingT = 0;

  // ---------- thumbnails rendered from the real models ----------
  function makeThumbs() {
    const T = THREE;
    let r;
    try { r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch (e) { return; }
    r.setPixelRatio(1); r.setSize(120, 120);
    const sc = new T.Scene();
    sc.add(new T.HemisphereLight('#ffffff', '#f3d9a0', 0.95));
    const dl = new T.DirectionalLight('#ffffff', 0.6); dl.position.set(3, 6, 4); sc.add(dl);
    const cam = new T.PerspectiveCamera(32, 1, 0.05, 50);
    const shot = obj => {
      sc.add(obj);
      const b = new T.Box3().setFromObject(obj), s = b.getSize(new T.Vector3()).length(), c = b.getCenter(new T.Vector3());
      cam.position.set(c.x + s * 0.95, c.y + s * 0.75, c.z + s * 1.25);
      cam.lookAt(c);
      r.render(sc, cam);
      const url = r.domElement.toDataURL();
      sc.remove(obj);
      return url;
    };
    CC.CORALS.forEach(c => { thumbs[c.id] = shot(new T.Mesh(CC.M.coralGeo(c.id, 0), CC.M.coralMat(c.id))); });
    CC.SYSTEMS.forEach(s => { thumbs[s.id] = shot(CC.M.system(s.id, 1)); });
    thumbs.clear = shot(new T.Mesh(CC.M.rubbleGeo, CC.M.vmat()));
    r.dispose();
  }

  // ---------- tray ----------
  function items() {
    if (tab === 'corals') return CC.CORALS.map(c => ({ t: 'coral', k: c.id, name: c.name, cost: c.cost, unlock: c.unlock, sub: zoneShort(c.zone) }));
    if (tab === 'gadgets') return CC.SYSTEMS.map(s => ({ t: 'sys', k: s.id, name: s.name, cost: s.cost, unlock: s.unlock, sub: s.power[0] > 0 ? `+${s.power[0]} power` : s.power[0] < 0 ? `${-s.power[0]} power` : 'No power' }));
    return [{ t: 'clear', k: 'clear', name: 'Clear rubble', cost: 8, unlock: 0, sub: 'Opens up tiles' }];
  }
  function renderTray() {
    document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    const S = G.S;
    $('cards').innerHTML = items().map(it => {
      const locked = S.done < it.unlock, on = mode && mode.t === it.t && mode.k === it.k;
      if (on) return `<div class="card on wide" role="group" aria-label="${esc(it.name)}" data-t="${it.t}" data-k="${it.k}" data-cost="${it.cost}">
        <div class="wh"><span class="thumb">${thumbs[it.k] ? `<img src="${thumbs[it.k]}" alt="">` : ''}</span><span class="wt"><span class="nm">${esc(it.name)}</span><span class="cost">${ICON.shell}${it.cost}${it.t === 'clear' ? ' per tile' : ''}</span></span><button class="x" data-act="cancel">Done</button></div>
        ${explain(it)}
      </div>`;
      return `<button class="card${on ? ' on' : ''}${locked ? ' locked' : ''}" data-t="${it.t}" data-k="${it.k}" data-cost="${it.cost}" ${locked ? 'aria-disabled="true"' : ''}>
        <span class="thumb">${thumbs[it.k] ? `<img src="${thumbs[it.k]}" alt="">` : ''}${locked ? `<span class="lk">${ICON.lock}</span>` : ''}</span>
        <span class="nm">${esc(it.name)}</span>
        <span class="sub">${locked ? `After mission ${it.unlock}` : esc(it.sub)}</span>
        <span class="cost">${ICON.shell}${it.cost}</span>
      </button>`;
    }).join('');
    afford();
    const w = $('cards').querySelector('.wide');
    if (w) { const c = $('cards'), l = w.offsetLeft - c.offsetLeft; if (l < c.scrollLeft || l + w.offsetWidth > c.scrollLeft + c.clientWidth) c.scrollLeft = Math.max(0, l - 8); }
  }
  function afford() {
    document.querySelectorAll('#cards .card').forEach(c => c.classList.toggle('poor', G.S.shells < +c.dataset.cost));
  }
  // explanation shown inside the expanded tray card (no separate popup)
  function explain(it) {
    if (it.t === 'coral') {
      const c = G.CO[it.k];
      return `<p>${esc(c.blurb)}</p><div class="chips"><span>${zoneShort(c.zone)}</span><span>Grows ~${fmt(c.time * 2)}</span><span>Harvest ${ICON.shell}${c.value}</span><span>Heat ${c.heat >= 1.3 ? 'tough' : c.heat >= 1 ? 'okay' : 'fragile'}</span></div><small class="use">Tap sandy tiles to plant. Tap Done when finished.</small>`;
    }
    if (it.t === 'sys') {
      const s = G.SY[it.k], p = s.power[0];
      return `<p>${esc(s.blurb)}</p><div class="chips"><span>${p > 0 ? `Makes ${p} power` : p < 0 ? `Uses ${-p} power` : 'No power needed'}</span>${s.radius[0] ? `<span>Reach ${s.radius[0]} tile${s.radius[0] > 1 ? 's' : ''}</span>` : ''}<span>Upgrades to level 3</span></div><small class="use">Tap an empty sandy tile to build it.</small>`;
    }
    return `<p>Sweep away broken coral rubble so new corals can settle.</p><small class="use">Tap grey rubble tiles to clear them.</small>`;
  }
  function info() { $('info').hidden = true; }
  // collapse the bottom build tray down to a single button
  function applyTray() {
    const min = !!G.S.trayMin;
    $('dock').classList.toggle('min', min);
    $('traytog').setAttribute('aria-expanded', !min);
    $('traytog').querySelector('.tl').textContent = min ? 'Build menu' : 'Hide';
    $('traytog').setAttribute('aria-label', min ? 'Show build menu' : 'Hide build menu');
    if (min && mode) setMode(null);
    hudT = 1;
  }
  UI.applyTray = applyTray;
  function setMode(m) {
    mode = m;
    if (m) closeInspector();
    renderTray(); info(); refreshOverlay();
    if (!m) CC.W.ghost(null);
    document.body.classList.toggle('placing', !!m);
  }
  UI.setMode = setMode;

  // ---------- overlay / hover ----------
  function refreshOverlay() {
    if (!CC.W.ready) return;
    const S = G.S, map = new Map();
    if (sensorView) {
      const k = mode && mode.t === 'coral' ? mode.k : null;
      S.tiles.forEach((t, i) => {
        if (!G.cov(i).sensed || t.t === 'rock') return;
        const kk = k || (t.c ? t.c.k : 'brain');
        if (t.t === 'rubble' && !t.c) { map.set(i, ['#8a8a8a', 0.25]); return; }
        const m = G.growthInfo(i, kk).m;
        map.set(i, [m >= 1.15 ? '#3ddc84' : m <= 0.85 ? '#ff5d5d' : '#ffe066', 0.42]);
      });
    }
    const showRange = (i, k, lv) => { const r = G.SY[k].radius[lv - 1]; if (r) G.nb(i, r, j => { if (!map.has(j) || !sensorView) map.set(j, ['#7df9ff', 0.28]); }); };
    if (sel >= 0 && S.tiles[sel].s) showRange(sel, S.tiles[sel].s.k, S.tiles[sel].s.lv);
    const hi = hover && hover.kind === 'tile' ? hover.i : -1;
    if (mode && hi >= 0) {
      const why = G.can(mode, hi);
      if (mode.t === 'sys') showRange(hi, mode.k, 1);
      map.set(hi, [why ? '#ff5d5d' : '#5dffa0', 0.55]);
      CC.W.ghost(mode, hi, !why);
    } else {
      CC.W.ghost(null);
      if (hi >= 0 && !map.has(hi)) map.set(hi, ['#ffffff', 0.22]);
    }
    if (sel >= 0) map.set(sel, ['#ffffff', 0.45]);
    CC.W.overlay(map);
  }
  function tipFor(p) {
    const S = G.S;
    if (!p) return '';
    if (p.kind === 'star') return '<b>Crown-of-thorns starfish</b>Click to pluck it off (+5 shells)';
    if (p.kind === 'debris') return '<b>Litter</b>Click to collect (+4 shells)';
    const t = S.tiles[p.i];
    if (!t) return '';
    const sensed = G.cov(p.i).sensed;
    if (mode) {
      const why = G.can(mode, p.i);
      if (why) return `<span class="bad">${esc(why)}</span>`;
      if (mode.t === 'coral') {
        if (!sensed) return `Plant ${esc(G.CO[mode.k].name)}<small>${CC.ZONES[t.z]} · place a sensor nearby to read this spot</small>`;
        const gi = G.growthInfo(p.i, mode.k);
        return `Plant here: growth <b>${Math.round(gi.m * 100)}%</b>${gi.f.map(f => `<small class="${f[1] >= 1 ? 'good' : 'bad'}">${esc(f[0])}</small>`).join('')}`;
      }
      return mode.t === 'clear' ? 'Clear this rubble (8 shells)' : `Build ${esc(G.SY[mode.k].name)} here`;
    }
    if (t.c) {
      const c = t.c, d = G.CO[c.k];
      if (c.st === 2 && !c.bl) return `<b>${esc(d.name)}</b>Ready! Click to harvest (+${Math.round(d.value * (c.hp >= 50 ? 1 : 0.5))})`;
      return `<b>${esc(d.name)}</b>${c.bl ? 'Bleached' : ['Sprout', 'Juvenile'][c.st] + ` · ${Math.round(c.g * 100)}%`}${t.al ? '<small class="bad">Algae! Click to scrub</small>' : ''}`;
    }
    if (t.s) return `<b>${esc(G.SY[t.s.k].name)}</b>Level ${t.s.lv} · click to manage`;
    if (t.al) return 'Algae · click to scrub it off';
    if (t.t === 'rubble') return 'Rubble · use Clear rubble in Tools';
    if (t.t === 'rock') return 'A big rock';
    const trait = t.rv && t.tr ? { seep: 'Nutrient seep: corals grow faster here', spring: 'Cool spring: protects from heat', silt: 'Silty patch: corals grow slower' }[t.tr] : '';
    return `${CC.ZONES[t.z]} · sand${trait ? `<small class="${t.tr === 'silt' ? 'bad' : 'good'}">${trait}</small>` : sensed ? '' : '<small>Unscanned. A sensor can reveal hidden spots.</small>'}`;
  }
  function onHover(p) {
    hover = p;
    refreshOverlay();
    const tip = $('tip'), h = tipFor(p);
    if (!h) { tip.hidden = true; document.body.style.cursor = ''; return; }
    tip.innerHTML = h; tip.hidden = false;
    const w = innerWidth;
    tip.style.left = Math.min(w - tip.offsetWidth - 8, p.x + 16) + 'px';
    tip.style.top = (p.y + 18) + 'px';
    document.body.style.cursor = 'pointer';
  }
  function onTap(p) {
    unlockAudio();
    const S = G.S;
    if (!p) { closeInspector(); return; }
    if (p.kind === 'star') return G.removeStar(p.id);
    if (p.kind === 'debris') return G.collect(p.i);
    const i = p.i, t = S.tiles[i];
    if (t.c && t.c.st === 2 && !t.c.bl && (!mode || mode.t === 'coral')) { G.harvest(i); return refreshAfter(); }
    if (mode) {
      if (mode.t === 'coral') G.plant(i, mode.k);
      else if (mode.t === 'sys') { if (G.build(i, mode.k)) setMode(null); }
      else if (mode.t === 'clear') G.clear(i);
      return refreshAfter();
    }
    if (t.db) { G.collect(i); return refreshAfter(); }
    if (t.al) { G.scrub(i); return refreshAfter(); }
    select(i);
  }
  function refreshAfter() { refreshOverlay(); if (hover) onHover(hover); hudT = 1; }

  // ---------- inspector ----------
  function select(i) { sel = i; $('insp').hidden = false; renderInspector(); refreshOverlay(); }
  function closeInspector() { if (sel < 0) return; sel = -1; $('insp').hidden = true; refreshOverlay(); }
  const bar = (v, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, v))}%"></i></div>`;
  function renderInspector() {
    if (sel < 0) return;
    const S = G.S, t = S.tiles[sel], cv = G.cov(sel), el = $('insp');
    let h = '';
    const where = `${CC.ZONES[t.z]}${t.rv && t.tr ? ' · ' + { seep: 'nutrient seep', spring: 'cool spring', silt: 'silty patch' }[t.tr] : ''}`;
    if (t.c) {
      const c = t.c, d = G.CO[c.k];
      const stage = c.st === 2 ? 'Fully grown' : ['Sprout', 'Juvenile'][c.st];
      const status = c.bl ? '<span class="tag bad">Bleached</span>' : c.ea && S.t - c.ea < 1 ? '<span class="tag bad">Being eaten!</span>' : c.hp < 50 ? '<span class="tag warn">Weak</span>' : '<span class="tag good">Healthy</span>';
      h += `<div class="ih"><img src="${thumbs[c.k] || ''}" alt=""><div><b>${esc(d.name)}</b><small>${where}</small></div>${status}</div>`;
      h += `<label>${stage}${c.st < 2 ? ` · ${Math.round(c.g * 100)}%` : ''}</label>${bar(c.st === 2 ? 100 : (c.st + c.g) / 2 * 100, 'grow')}`;
      h += `<label>Health ${Math.round(c.hp)}</label>${bar(c.hp, c.hp < 40 ? 'hp low' : 'hp')}`;
      if (cv.sensed) {
        const gi = G.growthInfo(sel, c.k);
        h += `<label>Growth speed <b>${Math.round(gi.m * 100)}%</b></label><ul class="factors">${gi.f.map(f => `<li class="${f[1] >= 1 ? 'good' : 'bad'}">${esc(f[0])}<span>${f[1] >= 1 ? '+' : ''}${Math.round((f[1] - 1) * 100)}%</span></li>`).join('') || '<li>Normal conditions</li>'}</ul>`;
      } else h += `<p class="hint">Place a Reef sensor nearby to see what speeds up or slows down this coral.</p>`;
      h += `<div class="acts">${c.st === 2 ? `<button class="go" data-act="harvest">Harvest ${ICON.shell}${Math.round(d.value * (c.hp >= 50 ? 1 : 0.5))}</button>` : ''}${t.al ? '<button data-act="scrub">Scrub algae</button>' : ''}<button class="ghost" data-act="remove">Remove</button></div>`;
    } else if (t.s) {
      const s = t.s, d = G.SY[s.k], l = s.lv - 1, p = d.power[l];
      const eff = [];
      if (p > 0) eff.push(`Makes ${p} power`); else if (p < 0) eff.push(`Uses ${-p} power`);
      if (d.radius[l]) eff.push(`Reach ${d.radius[l]} tile${d.radius[l] > 1 ? 's' : ''}`);
      if (d.growth) eff.push(`+${Math.round(d.growth[l] * 100)}% growth`);
      if (d.lead) eff.push(`${d.lead[l]}s early warning`);
      if (d.cool) eff.push(`${Math.round(d.cool[l] * 100)}% heat shield`);
      if (d.rate) eff.push(`Zaps every ${d.rate[l]}s`);
      if (d.heal) eff.push(`Heals corals`);
      const under = p < 0 && G.power.ratio < 1;
      h += `<div class="ih"><img src="${thumbs[s.k] || ''}" alt=""><div><b>${esc(d.name)}</b><small>${where}</small></div><span class="pips">${[1, 2, 3].map(k => `<i class="${k <= s.lv ? 'on' : ''}"></i>`).join('')}</span></div>`;
      h += `<p>${esc(d.blurb)}</p><div class="chips">${eff.map(e => `<span>${e}</span>`).join('')}</div>`;
      if (under) h += `<p class="hint bad">Not enough power: running at ${Math.round(G.power.ratio * 100)}%. Build or upgrade Solar buoys.</p>`;
      if (s.k === 'sensor') h += `<p class="hint">Turn on <b>Sensor view</b> to see good spots (green) and bad spots (red) in range.</p>`;
      const up = s.lv < 3 ? d.up[l] : 0;
      h += `<div class="acts">${up ? `<button class="go" data-act="upgrade">Upgrade ${ICON.shell}${up}</button>` : '<span class="tag good">Max level</span>'}<button class="ghost" data-act="remove">Sell</button></div>`;
    } else {
      h += `<div class="ih"><div><b>${t.t === 'rubble' ? 'Rubble' : t.t === 'rock' ? 'Rock' : 'Sandy spot'}</b><small>${where}</small></div></div>`;
      if (!cv.sensed) h += `<p class="hint">Unscanned. A Reef sensor nearby reveals hidden seeps, cool springs and silty patches.</p>`;
      else if (t.tr) h += `<p>${{ seep: 'Nutrients bubble up here. Corals grow 35% faster.', spring: 'Cool water seeps up here, shielding corals from heat waves.', silt: 'Fine silt settles here. Corals grow 35% slower.' }[t.tr]}</p>`;
      else h += `<p>Nothing special here. Pick a coral whose favourite depth is ${CC.ZONES[t.z]}.</p>`;
      if (t.t === 'rubble') h += `<div class="acts"><button class="go" data-act="clear">Clear ${ICON.shell}8</button></div>`;
    }
    el.innerHTML = `<button class="close" data-act="close" aria-label="Close">×</button>` + h;
  }

  // ---------- HUD ----------
  function updateHUD() {
    const S = G.S, p = G.power;
    $('shells').textContent = Math.floor(S.shells);
    $('power').textContent = `${p.use}/${p.cap}`;
    $('r-power').classList.toggle('bad', p.use > p.cap);
    $('r-power').hidden = !(p.cap || p.use);
    const h = G.health, st = G.stage();
    $('health').textContent = h;
    $('hbar').style.width = h + '%';
    $('stagename').textContent = CC.STAGES[st][1];
    $('r-health').dataset.stage = st;
    // celebrate reaching a new reef stage (the stage name is hidden on small phones)
    // announce only a new best stage, not one regained after a dip
    if (G.S.bs == null) G.S.bs = st;
    if (st > G.S.bs) { G.S.bs = st; toast(`<b>Reef stage: ${CC.STAGES[st][1]}!</b> Reef health reached ${CC.STAGES[st][0]}.`, 'win', 4500); SND.good(); }
    lastStage = st;
    watchHealth(h);
    $('r-health').title = `Reef health ${h} · ${CC.STAGES[st][1]} · tap for details`;
    const sensed = G.hasSensor();
    $('r-water').hidden = !sensed;
    if (sensed) {
      $('temp').textContent = S.temp.toFixed(1) + '°C';
      $('r-temp').classList.toggle('bad', S.temp > 29.5);
      $('clarity').textContent = Math.round(100 * (1 - S.poll)) + '%';
      $('r-clar').classList.toggle('bad', S.poll > 0.3);
    }
    $('sv').hidden = G.countSys('sensor') === 0;
    $('sv').setAttribute('aria-pressed', sensorView);
    // banner
    const lines = [];
    for (const q of S.ev.q) if (q.w) { const E = CC.EVENTS[q.k]; lines.push(`<div class="ev ${E.bad ? 'bad' : 'good'}"><b>${esc(E.name)}</b> in ${fmt(Math.max(0, q.at - S.t))}<small>${esc(E.warn)}</small></div>`); }
    for (const a of S.ev.a) { const E = CC.EVENTS[a.k]; lines.push(`<div class="ev ${E.bad ? 'bad' : 'good'} now"><b>${esc(E.name)}</b> · ${fmt(Math.max(0, a.end - S.t))} left</div>`); }
    if (S.stars.length) lines.push(`<div class="ev bad now"><b>${S.stars.length} starfish</b> on the reef · click them!</div>`);
    const bh = lines.join('');
    if ($('banner').dataset.h !== bh) { $('banner').innerHTML = bh; $('banner').dataset.h = bh; }
    renderMission();
    afford();
    const hb = Math.round($('hud').getBoundingClientRect().bottom + 10) + 'px';
    if (document.body.style.getPropertyValue('--hud-b') !== hb) document.body.style.setProperty('--hud-b', hb);
    // phone buttons sit just above the tray, beside the message stack
    const tr = Math.round(innerHeight - Math.min($('tray').getBoundingClientRect().top, $('info').hidden ? 1e9 : $('info').getBoundingClientRect().top) + 10) + 'px';
    if (document.body.style.getPropertyValue('--tray-h') !== tr) document.body.style.setProperty('--tray-h', tr);
    const db = Math.round(innerHeight - $('dock').getBoundingClientRect().top + 10) + 'px';
    if (document.body.style.getPropertyValue('--dock-h') !== db) document.body.style.setProperty('--dock-h', db);
    if (sel >= 0) renderInspector();
  }
  const hideBtn = `<button class="mhide" data-act="mis-hide" aria-label="Hide missions" title="Hide (M)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>`;
  // why is reef health what it is? used by the health pill and the drop warning
  function healthReasons() {
    const p = G.healthParts(), out = [];
    if (p.algae) out.push([p.algaePen, `Algae on ${p.algae} tile${p.algae > 1 ? 's' : ''} (−${p.algaePen}). Tap algae to scrub it, or build a Filter garden.`]);
    if (p.stars) out.push([p.starPen + 2, `${p.stars} starfish eating corals (−${p.starPen}). Tap them to pluck them off.`]);
    if (p.bleached) out.push([p.bleached * 2, `${p.bleached} bleached coral${p.bleached > 1 ? 's' : ''} count for less until they recover. Chill pumps prevent this.`]);
    if (p.weak) out.push([p.weak * 1.5, `${p.weak} weak coral${p.weak > 1 ? 's' : ''}. They heal slowly when conditions are calm.`]);
    if (p.murky > 0.2) out.push([6, 'Murky runoff in the water.']);
    out.sort((a, b) => b[0] - a[0]);
    return { p, out };
  }
  function healthBreakdown() {
    const { p, out } = healthReasons();
    const lines = [`Coral cover ${Math.round(p.cover * 100)}%`, `${p.species} of ${CC.CORALS.length} species`].concat(out.slice(0, 2).map(x => x[1]));
    toast(`<b>Reef health ${p.health}</b> ${lines.map(esc).join(' · ')}`, '', 7000);
  }
  let hHist = [], hWarnT = -1e9;
  function watchHealth(h) {
    const t = G.S.t;
    hHist.push([t, h]);
    while (hHist.length && hHist[0][0] < t - 12) hHist.shift();
    if (hHist.length < 2 || t < hHist[0][0]) { if (t < hHist[0][0]) hHist = [[t, h]]; return; }
    const drop = Math.max(...hHist.map(x => x[1])) - h;
    if (drop >= 8 && t - hWarnT > 45) {
      hWarnT = t;
      const { out } = healthReasons();
      toast(`<b>Reef health is dropping</b> ${esc(out.length ? out[0][1] : 'Check on your corals.')}`, 'bad', 6000);
    }
  }
  function renderMission() {
    const S = G.S, pr = G.progress(), el = $('mission');
    let h;
    if (!pr) h = `<div class="mh"><span>All ${CC.MISSIONS.length} missions done</span><span class="more" aria-hidden="true"></span>${hideBtn}</div><h2>Reef restored!</h2><p>You brought this reef back to life. Keep growing, harvesting and decorating your paradise.</p><div class="stats"><span>${S.stats.planted} planted</span><span>${S.stats.harvested} frags</span><span>${S.stats.starfish} starfish</span></div>`;
    else if (G.breakLeft() > 0) {
      // quiet pause: keep showing the finished mission as complete until the next one begins
      const pm = CC.MISSIONS[S.done - 1];
      h = `<div class="mh"><span>Mission ${S.done} of ${CC.MISSIONS.length}<span class="cnt"> · done</span></span><span class="tag good rw">Complete</span><span class="more" aria-hidden="true"></span>${hideBtn}</div><h2>${esc(pm.title)}</h2><p>${esc(pm.text)}</p>${bar(100, 'grow')}<small class="pc">Done!</small>`;
    }
    else h = `<div class="mh"><span>Mission ${S.done + 1} of ${CC.MISSIONS.length}<span class="cnt"> · ${Math.floor(pr.c)}/${pr.n}</span></span><span class="rw">${ICON.shell}${pr.m.reward}</span><span class="more" aria-hidden="true"></span>${hideBtn}</div><h2>${esc(pr.m.title)}</h2><p>${esc(pr.m.text)}</p>${bar(pr.c / pr.n * 100, 'grow')}<small class="pc">${Math.floor(pr.c)} / ${pr.n}</small>`;
    h += `<div class="ladder" aria-label="Missions">${CC.MISSIONS.map((m, k) => `<i class="${k < S.done ? 'done' : k === S.done ? 'cur' : ''}" title="${esc(m.title)}"></i>`).join('')}</div>`;
    if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
    el.setAttribute('aria-expanded', el.classList.contains('open'));
  }
  // light up the mission card; on phones also unfold it for a few seconds
  let foldT = 0;
  // mission card can be hidden completely; a flag button with a badge stands in for it
  function applyMis() {
    const min = !!G.S.misMin, left = CC.MISSIONS.length - G.S.done;
    document.body.classList.toggle('mis-min', min);
    $('mission').hidden = min;
    $('misbtn').hidden = !min;
    $('misbadge').textContent = left > 0 ? G.S.done + 1 : '';
    $('misbadge').hidden = left <= 0;
    $('misbtn').setAttribute('aria-label', left > 0 ? `Show missions (mission ${G.S.done + 1} of ${CC.MISSIONS.length})` : 'Show missions (all done)');
    if (!min) $('misbtn').classList.remove('new');
    hudT = 1;
  }
  function setMis(min) { G.S.misMin = min ? 1 : 0; applyMis(); if (!min) { renderMission(); flashMission(true); } }
  function flashMission(unfold) {
    const el = $('mission');
    if (G.S.misMin) { const b = $('misbtn'); b.classList.remove('new'); void b.offsetWidth; b.classList.add('new'); applyMis(); return; }
    el.classList.remove('new'); void el.offsetWidth; el.classList.add('new');
    if (unfold && matchMedia('(max-width: 860px)').matches) {
      el.classList.add('open'); clearTimeout(foldT);
      foldT = setTimeout(() => { el.classList.remove('open'); renderMission(); }, 8000);
    }
    renderMission();
  }

  // ---------- toasts & floaters ----------
  function toast(text, kind = '', ms = 3800) {
    const d = document.createElement('div');
    d.className = 'toast ' + kind;
    d.innerHTML = text;
    // messages stack above the build menu, newest nearest to it
    $('toasts').append(d);
    const max = matchMedia('(max-width: 860px)').matches ? 2 : 3;
    while ($('toasts').children.length > max) $('toasts').firstChild.remove();
    hudT = 1;
    setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 400); }, ms);
  }
  UI.toast = toast;
  function floater(text, sp, cls = '') {
    if (!sp || !sp.on) return;
    const d = document.createElement('div');
    d.className = 'float ' + cls;
    d.innerHTML = text;
    d.style.left = sp.x + 'px'; d.style.top = sp.y + 'px';
    $('floats').appendChild(d);
    setTimeout(() => d.remove(), 1300);
  }

  // ---------- game events ----------
  UI.on = (e, d) => {
    if (!ready) return;
    const W = CC.W, S = G.S;
    const at = (i, y = 0.5) => { const p = W.pos(i); return [p.x, W.top(i) + y, p.z]; };
    switch (e) {
      case 'msg': toast(esc(d), 'warn', 2200); SND.no(); break;
      case 'plant': SND.plant(); floater(`−${d.cost}`, W.tilePoint(d.i, 0.4), 'cost'); W.burst(...at(d.i, 0.1), '#fff3b0', 12, 1, 1); break;
      case 'harvest': SND.harvest(); floater(`+${d.v} ${ICON.shell}`, W.tilePoint(d.i, 0.9), 'gain'); W.burst(...at(d.i, 0.6), '#ffe066', 26, 1.8, 2); break;
      case 'clear': SND.build(); W.burst(...at(d.i, 0.1), '#d9d2c3', 18, 1.5, 1); break;
      case 'scrub': if (!d.auto) SND.coin(); W.burst(...at(d.i, 0.15), '#8bd450', 14, 1.2, 1); break;
      case 'collect': SND.coin(); floater(`+${d.v} ${ICON.shell}`, W.tilePoint(d.i, 0.5), 'gain'); W.burst(...at(d.i, 0.2), '#ffffff', 14, 1.2, 1.4); break;
      case 'build': case 'upgrade': SND.build(); W.burst(...at(d.i, 0.3), '#7df9ff', 24, 1.6, 1.6); if (e === 'build') floater('Built!', W.tilePoint(d.i, 1.1), 'gain'); if (e === 'upgrade') toast(`${esc(G.SY[d.k].name)} upgraded to level ${d.lv}`, 'good', 2200); break;
      case 'removed': SND.coin(); if (d.v) floater(`+${d.v} ${ICON.shell}`, W.tilePoint(d.i, 0.5), 'gain'); closeInspector(); break;
      case 'star': SND.coin(); floater(`+${d.v} ${ICON.shell}`, W.toScreen(d.x, 0.8, d.z), 'gain'); break;
      case 'zap': SND.zap(); W.zap(d.i, d.x, d.z); floater(`+3 ${ICON.shell}`, W.toScreen(d.x, 0.9, d.z), 'gain'); zapN++; zapT = S.t; break;
      case 'mature': if (S.t - dingT > 0.6) { dingT = S.t; SND.ding(); } W.burst(...at(d.i, 0.7), '#fff6a0', 10, 0.8, 1); break;
      case 'bleach': W.burst(...at(d.i, 0.6), '#ffffff', 10, 0.6, 0.8); break;
      case 'lost': SND.bad(); toast(`A ${esc(G.CO[d.k].name.toLowerCase())} died and crumbled to rubble.`, 'bad'); break;
      case 'warn': { const E = CC.EVENTS[d.k]; toast(`<b>Sensor alert</b> ${esc(E.warn)}.`, E.bad ? 'bad' : 'good'); SND.ding(); break; }
      case 'event': { const E = CC.EVENTS[d.k]; toast(`<b>${esc(E.name)}</b> ${esc(E.start)}${E.start2 ? ' ' + esc(E.start2) : ''}`, E.bad ? 'bad' : 'good', 5000); E.bad ? SND.bad() : SND.good(); if (d.k === 'parrot') W.drift('#ff8fc7', 40); break; }
      case 'eventEnd': { const E = CC.EVENTS[d.k]; if (E.end) toast(esc(E.end), '', 3000); break; }
      case 'spawnBurst': W.burst(...at(d.i, 0.5), '#ffb3d9', 24, 0.6, 2.5); break;
      case 'drift': W.drift(d.c, d.n); break;
      case 'fail': SND.bad(); toast(esc(d), 'bad', 6000); break;
      case 'missionStart':
        SND.good();
        if (G.S.misMin) toast(`<b>New mission:</b> ${esc(d.m.title)}`, 'good', 4000);
        flashMission(true);
        break;
      case 'mission': {
        SND.mission();
        const last = d.idx === CC.MISSIONS.length - 1;
        toast(`<b>Mission complete: ${esc(d.m.title)}</b> +${d.m.reward} shells${d.unlocks.length ? `<small>New: ${d.unlocks.map(esc).join(', ')}</small>` : ''}`, 'win', 6000);
        W.burst(0, 3, 0, '#ffe066', 60, 4, 2);
        W.burst(0, 3, 0, '#ff8fc7', 40, 4, 2);
        $('mission').classList.remove('pop'); void $('mission').offsetWidth; $('mission').classList.add('pop');
        renderTray(); applyMis();
        if (last) setTimeout(() => showModal('final'), 900);
        break;
      }
    }
  };

  // ---------- modal ----------
  function showModal(kind) {
    const m = $('modal');
    let h;
    if (kind === 'code') {
      const code = G.makeCode();
      h = `<h1>Save code</h1><p>Write this down or copy it. Type it in on any browser or computer to get this reef back. The code gets longer as your reef grows.</p>
        <div class="code" id="codebox">${code}</div>
        <div class="acts"><button class="go" data-act="copy">Copy code</button><span id="copied" class="tag good" hidden>Copied!</span></div>
        <h2>Enter a code</h2>
        <textarea id="codein" rows="3" spellcheck="false" autocomplete="off" autocapitalize="characters" placeholder="Type or paste a save code"></textarea>
        <p class="hint">Loading a code replaces the reef you have now, so copy your current code first if you want to keep it.</p>
        <p id="codemsg" class="hint bad" hidden></p>
        <div class="acts"><button class="go" data-act="loadcode">Load reef</button><button class="ghost" data-act="modal-close">Close</button></div>`;
    } else if (kind === 'final') h = `<h1>Reef paradise!</h1><p>Turtles, mantas and clouds of fish have come home to the reef you grew. Thank you, reef keeper.</p><button class="go big" data-act="modal-close">Keep playing</button>`;
    else h = `<h1>Coral Cove</h1><p class="lead">This patch of reef has gone quiet. Plant corals, tend them with gadgets and bring the fish back.</p>
      <ol class="how"><li><b>Plant</b> corals from the tray onto sandy tiles.</li><li><b>Harvest</b> sparkling, fully grown corals for shells. They regrow.</li><li><b>Build</b> gadgets: solar power, sensors, pumps and starfish-zapping bots.</li><li><b>Watch out</b> for heat waves, algae and hungry starfish.</li><li><b>Follow ${CC.MISSIONS.length} missions</b> in the mission card. They teach you the ropes, pay shells and unlock new corals and gadgets as the reef goes from Barren to Paradise.</li></ol>
      <p class="keys">Drag to look around · right-drag or two fingers to pan · scroll or pinch to zoom · Esc to stop placing · B hides the build menu · M hides missions</p>
      <button class="go big" data-act="modal-close">${G.S.welcomed ? 'Back to the reef' : 'Dive in'}</button>
      <button class="ghost" data-act="code">${G.S.welcomed ? 'Save code' : 'I have a save code'}</button>
      ${G.S.welcomed ? '<button class="ghost danger" data-act="reset">Start a new reef</button>' : ''}`;
    m.querySelector('.box').innerHTML = h;
    m.hidden = false;
  }
  let resetArm = 0;
  function selectCode() { const r = document.createRange(); r.selectNodeContents($('codebox')); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); }

  // ---------- wiring ----------
  function unlockAudio() { if (ac && ac.state === 'suspended') ac.resume(); }
  function act(a, btn) {
    const S = G.S;
    unlockAudio();
    if (a === 'cancel') return setMode(null);
    if (a === 'close') return closeInspector();
    if (a === 'harvest') G.harvest(sel);
    if (a === 'scrub') G.scrub(sel);
    if (a === 'clear') G.clear(sel);
    if (a === 'upgrade') G.upgrade(sel);
    if (a === 'remove') { G.remove(sel); return; }
    if (a === 'code') { showModal('code'); return; }
    if (a === 'mis-hide') { setMis(true); return; }
    if (a === 'copy') {
      const code = $('codebox').textContent;
      const done = () => { $('copied').hidden = false; };
      try { navigator.clipboard.writeText(code).then(done, () => selectCode()); } catch (e) { selectCode(); }
      return;
    }
    if (a === 'loadcode') {
      const err = G.applyCode($('codein').value);
      if (err) { $('codemsg').textContent = err; $('codemsg').hidden = false; SND.no(); return; }
      setMode(null); closeInspector();
      CC.W.rebuild(); renderTray(); applyTray(); applyMis(); updateHUD();
      $('btn-sound').setAttribute('aria-pressed', !!G.S.sound);
      $('modal').hidden = true;
      SND.mission();
      toast('<b>Reef restored from code!</b> Welcome back, reef keeper.', 'win', 4000);
      return;
    }
    if (a === 'modal-close') { const first = !S.welcomed; $('modal').hidden = true; S.welcomed = 1; G.save(); if (first) flashMission(true); return; }
    if (a === 'reset') {
      if (Date.now() - resetArm > 3000) { resetArm = Date.now(); btn.textContent = 'Tap again to erase this reef'; return; }
      G.reset(); location.reload(); return;
    }
    hudT = 1;
  }
  function bind() {
    document.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (b) { act(b.dataset.act, b); return; }
      const card = e.target.closest('.card');
      if (card && card.classList.contains('wide')) return;
      if (card) {
        unlockAudio();
        const it = items().find(x => x.t === card.dataset.t && x.k === card.dataset.k);
        if (G.S.done < it.unlock) { toast(`${esc(it.name)} unlocks after mission ${it.unlock}.`, 'warn', 2200); SND.no(); return; }
        if (mode && mode.t === it.t && mode.k === it.k) setMode(null); else setMode({ t: it.t, k: it.k });
        return;
      }
      const tb = e.target.closest('#tabs button');
      if (tb) { tab = tb.dataset.tab; renderTray(); }
    });
    $('sv').addEventListener('click', () => { sensorView = !sensorView; refreshOverlay(); updateHUD(); });
    $('traytog').addEventListener('click', () => { G.S.trayMin = G.S.trayMin ? 0 : 1; applyTray(); });
    $('btn-help').addEventListener('click', () => showModal('help'));
    $('r-health').addEventListener('click', () => { unlockAudio(); healthBreakdown(); });
    $('r-health').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); healthBreakdown(); } });
    $('btn-code').addEventListener('click', () => showModal('code'));
    $('btn-sound').addEventListener('click', () => { G.S.sound = G.S.sound ? 0 : 1; $('btn-sound').setAttribute('aria-pressed', !!G.S.sound); unlockAudio(); SND.ding(); });
    $('btn-sound').setAttribute('aria-pressed', !!G.S.sound);
    const toggleMission = e => {
      if (e && e.target && e.target.closest && e.target.closest('[data-act]')) return;
      clearTimeout(foldT); $('mission').classList.toggle('open'); $('mission').classList.remove('new'); renderMission(); hudT = 1; };
    $('mission').addEventListener('click', toggleMission);
    $('misbtn').addEventListener('click', () => setMis(false));
    $('mission').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleMission(); } });
    window.addEventListener('keydown', e => {
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (e.key === 'Escape') { if (!$('modal').hidden) $('modal').hidden = true; else if (mode) setMode(null); else closeInspector(); }
      if (e.key.toLowerCase() === 'm') setMis(!G.S.misMin);
      if (e.key.toLowerCase() === 'b') { G.S.trayMin = G.S.trayMin ? 0 : 1; applyTray(); }
      if (e.key.toLowerCase() === 'v' && G.countSys('sensor')) { sensorView = !sensorView; refreshOverlay(); updateHUD(); }
    });
    window.addEventListener('pagehide', () => G.save());
    document.addEventListener('visibilitychange', () => { if (document.hidden) G.save(); });
  }

  UI.init = () => {
    ready = true;
    makeThumbs();
    $('hud-shell').innerHTML = ICON.shell; $('hud-bolt').innerHTML = ICON.bolt; $('hud-temp').innerHTML = ICON.temp; $('hud-drop').innerHTML = ICON.drop;
    renderTray(); bind(); applyTray(); applyMis();
    CC.W.onHover = onHover; CC.W.onTap = onTap; CC.W.onCancel = () => { setMode(null); closeInspector(); };
    updateHUD();
    if (!G.S.welcomed) showModal('welcome');
    if (G.away > 20) toast(`Welcome back! Your corals kept growing for ${fmt(G.away)} while you were away.`, 'good', 5000);
  };
  UI.update = dt => {
    hudT += dt; ovT += dt;
    // summarise a swarm the guard bots cleared, once things go quiet
    if (zapN && G.S.t - zapT > 2.5) { toast(`<b>Star guard bots</b> zapped ${zapN} crown-of-thorns starfish (+${zapN * 3} shells).`, 'good', 4500); zapN = 0; }
    if (hudT > 0.25) { hudT = 0; updateHUD(); }
    if (ovT > 0.6) { ovT = 0; if (sensorView || sel >= 0) refreshOverlay(); }
  };
})();

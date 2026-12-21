// Boot: load state, build the world, run the loop.
(() => {
  const fail = msg => { const el = document.getElementById('err'); if (el) { el.hidden = false; el.textContent = 'Something went wrong: ' + msg; } };
  window.addEventListener('error', e => fail(e.message));
  let started = false;
  function start(data) {
    if (started) return;
    started = true;
    if (!window.THREE) { fail('the 3D library could not load. Check your connection and reload.'); return; }
    CC.G.load(data);
    CC.W.init(document.getElementById('stage'), CC.G.S);
    CC.UI.init();
    document.getElementById('loading').remove();
    let last = performance.now();
    const frame = now => {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      CC.G.tick(dt);
      CC.W.update(dt, now / 1000);
      CC.UI.update(dt);
      requestAnimationFrame(frame);
    };
    CC.W.update(0.016, last / 1000);
    requestAnimationFrame(frame);
    const hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(() => CC.G.snapshot());
  }
  const hot = window.claude && window.claude.hot;
  if (hot && hot.ready) hot.ready(start); else start(hot && hot.data ? hot.data : null);
})();

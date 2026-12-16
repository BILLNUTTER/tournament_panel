// Gentle falling snow on a canvas behind the page content. Can be switched off with the snowflake button.
(function () {
  const KEY = 'ts_snow';
  let started = false;

  TS.initSnow = function () {
    if (started) return;
    started = true;
    const cv = document.getElementById('snow');
    const btn = document.getElementById('snow-toggle');
    if (!cv) return;
    const ctx = cv.getContext('2d');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let on = !reduce;
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === 'on') on = true;
      if (saved === 'off') on = false;
    } catch (e) { /* storage blocked: keep default */ }

    let W = 0, H = 0, dpr = 1, flakes = [], raf = 0, last = 0;

    const make = (anywhere) => {
      const big = Math.random() > 0.86;
      return {
        x: Math.random() * W, y: anywhere ? Math.random() * H : -12,
        r: big ? 3.6 + Math.random() * 2.4 : 0.9 + Math.random() * 1.9,
        vy: big ? 26 + Math.random() * 22 : 16 + Math.random() * 34,
        phase: Math.random() * 6.28, speed: 0.4 + Math.random() * 0.9, amp: 8 + Math.random() * 22,
        a: 0.5 + Math.random() * 0.45, big, rot: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.8,
      };
    };

    const resize = () => {
      // the canvas covers the top of the page (header and banner); public.js sets its height
      const hero = document.querySelector('.hero');
      const h = hero ? Math.round(hero.getBoundingClientRect().bottom + window.scrollY) : 340;
      cv.style.height = h + 'px';
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = cv.clientWidth || window.innerWidth; H = cv.clientHeight || h;
      cv.width = W * dpr; cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(90, (W * H) / 9000));
      while (flakes.length < target) flakes.push(make(true));
      flakes.length = Math.min(flakes.length, target);
    };

    const crystal = (f, x) => {
      ctx.save();
      ctx.translate(x, f.y);
      ctx.rotate(f.rot);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(Math.cos(a) * -f.r, Math.sin(a) * -f.r);
        ctx.lineTo(Math.cos(a) * f.r, Math.sin(a) * f.r);
      }
      ctx.stroke();
      ctx.restore();
    };

    const frame = (t) => {
      const dt = Math.min((t - last) / 1000 || 0, 0.05);
      last = t;
      ctx.clearRect(0, 0, W, H);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.phase += f.speed * dt;
        f.rot += f.spin * dt;
        const x = f.x + Math.sin(f.phase) * f.amp;
        if (f.y > H + 12) { Object.assign(f, make(false), { x: Math.random() * W }); continue; }
        ctx.globalAlpha = f.a;
        if (f.big) crystal(f, x);
        else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(x, f.y, f.r, 0, 6.2832);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };

    const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, W, H); };
    const apply = () => {
      if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      cv.style.display = on ? 'block' : 'none';
      if (on) start(); else stop();
    };

    TS.snowResize = resize;
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (on) start();
    });
    if (btn) {
      btn.addEventListener('click', () => {
        on = !on;
        try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* ignore */ }
        apply();
        TS.toast(on ? 'Snow is on' : 'Snow is off');
      });
    }
    apply();
  };
})();

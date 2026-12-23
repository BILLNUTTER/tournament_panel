// Festive looks. By default the colours shuffle: a new look on every page reload and every time a tab is
// opened (never the same one twice in a row). Visitors can also lock a look from the palette button.
(function () {
  const THEMES = [
    { id: 'pine', name: 'Pine and Holly', colors: ['#0b3d2a', '#d62839', '#f2b632'] },
    { id: 'winter', name: 'Winter Night', colors: ['#10285a', '#e0364f', '#a9cdf7'] },
    { id: 'cane', name: 'Candy Cane', colors: ['#a3182c', '#1f7a4a', '#f2b632'] },
    { id: 'gala', name: 'Golden Gala', colors: ['#141414', '#9a7200', '#e5b93c'] },
    { id: 'aurora', name: 'Northern Lights', colors: ['#0b4250', '#7a4bd6', '#7be8c8'] },
    { id: 'cabin', name: 'Warm Cabin', colors: ['#5a1f32', '#c8553d', '#e9b44c'] },
    { id: 'berry', name: 'Berry Cheer', colors: ['#4a1a66', '#d6336c', '#ffc857'] },
    { id: 'frost', name: 'Frosty Morning', colors: ['#1b505f', '#e4572e', '#bfe3ee'] },
    { id: 'ember', name: 'Ember Glow', colors: ['#5a2410', '#c0392b', '#ffb347'] },
  ];
  const KEY = 'ts_theme';       // 'auto' (shuffle) or one theme id
  const LAST = 'ts_theme_last'; // the look shown last, so a reload never repeats it

  const saved = () => { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } };
  const lastShown = () => { try { return localStorage.getItem(LAST) || ''; } catch (e) { return ''; } };
  const remember = (id) => { try { localStorage.setItem(LAST, id); } catch (e) { /* ignore */ } };

  /** A random look that is different from `not`. */
  function randomId(not) {
    let id;
    do { id = THEMES[Math.floor(Math.random() * THEMES.length)].id; } while (id === not && THEMES.length > 1);
    return id;
  }

  function paint(id, animate) {
    const root = document.documentElement;
    if (animate) {
      root.classList.add('theme-anim');
      clearTimeout(paint.t);
      paint.t = setTimeout(() => root.classList.remove('theme-anim'), 700);
    }
    root.dataset.theme = id;
    remember(id);
    try {
      const meta = document.querySelector('meta[name=theme-color]');
      const c = getComputedStyle(root).getPropertyValue('--green-900').trim();
      if (meta && c) meta.setAttribute('content', c);
    } catch (e) { /* ignore */ }
  }

  const current = () => document.documentElement.dataset.theme || 'pine';

  // first paint: shuffle mode picks a new look on every reload, a chosen look stays
  const s0 = saved();
  paint(s0 === 'auto' || !THEMES.some((t) => t.id === s0) ? randomId(lastShown()) : s0, false);

  /** Called when the visitor switches tab: a new look every time (only in shuffle mode). */
  function shuffle() {
    if (saved() !== 'auto') return;
    paint(randomId(current()), true);
  }

  function build() {
    const btn = document.getElementById('theme-btn');
    const menu = document.getElementById('theme-menu');
    if (!btn || !menu) return;

    const render = () => {
      const s = saved();
      const swatch = (cols) => `<span class="sw">${cols.map(() => '<i></i>').join('')}</span>`;
      menu.innerHTML =
        `<p class="menu-h">Choose a look</p>` +
        `<button type="button" class="theme-opt${s === 'auto' ? ' on' : ''}" data-theme-id="auto"><span class="sw auto"><i></i><i></i><i></i></span><span class="tn2">Shuffle<small>New colours on every reload and tab</small></span></button>` +
        THEMES.map((t) => `<button type="button" class="theme-opt${s === t.id ? ' on' : ''}" data-theme-id="${t.id}">${swatch(t.colors)}<span class="tn2">${t.name}${current() === t.id && s === 'auto' ? '<small>Showing now</small>' : ''}</span></button>`).join('');
      menu.querySelectorAll('.theme-opt').forEach((el) => {
        const id = el.dataset.themeId;
        const cols = id === 'auto' ? ['#0b3d2a', '#d62839', '#f2b632'] : THEMES.find((t) => t.id === id).colors;
        el.querySelectorAll('.sw i').forEach((i, k) => { i.style.background = cols[k]; });
      });
    };
    const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hidden) { render(); menu.hidden = false; btn.setAttribute('aria-expanded', 'true'); } else close();
    });
    menu.addEventListener('click', (e) => {
      const opt = e.target.closest('.theme-opt');
      if (!opt) return;
      try { localStorage.setItem(KEY, opt.dataset.themeId); } catch (err) { /* ignore */ }
      const pick = opt.dataset.themeId;
      paint(pick === 'auto' ? randomId(current()) : pick, true);
      render();
      close();
      if (window.TS && TS.toast) {
        const name = opt.dataset.themeId === 'auto' ? 'Shuffle, new colours every time' : THEMES.find((t) => t.id === opt.dataset.themeId).name;
        TS.toast('Look: ' + name);
      }
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('.theme-wrap')) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();

  window.TSTheme = { THEMES, shuffle, current };
})();

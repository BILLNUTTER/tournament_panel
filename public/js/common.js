(function () {
  const TS = (window.TS = {});

  TS.esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  TS.$ = (sel, root = document) => root.querySelector(sel);
  TS.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // Admin page = /?admin=true  (the typo /?admin==true works too)
  TS.isAdminMode = () => {
    const v = new URLSearchParams(location.search).get('admin');
    return v === 'true' || v === '=true';
  };

  TS.token = {
    get: () => sessionStorage.getItem('ts_admin_token'),
    set: (t) => sessionStorage.setItem('ts_admin_token', t),
    clear: () => sessionStorage.removeItem('ts_admin_token'),
  };

  TS.api = async function (path, opts = {}) {
    const headers = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.admin) headers.Authorization = 'Bearer ' + (TS.token.get() || '');
    let res;
    try {
      res = await fetch(path, {
        method: opts.method || 'GET',
        headers,
        cache: 'no-store',
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (e) {
      const err = new Error('No connection. Check your internet and try again.');
      err.network = true;
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  };

  let toastTimer;
  TS.toast = (msg, type = 'ok') => {
    const el = document.getElementById('toast');
    el.className = 'show ' + type;
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.className = ''), 3200);
  };

  TS.fmtDate = (iso) =>
    !iso ? '-' : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  TS.fmtDateTime = (iso) =>
    !iso ? '-' : new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  TS.slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  TS.STAGE_LABEL = {
    league: 'League phase', playoff: 'Knockout playoffs', qf: 'Quarter-finals', sf: 'Semi-finals', final: 'Final',
  };
  TS.STAGE_SHORT = { league: 'MD', playoff: 'Playoff', qf: 'Quarter-final', sf: 'Semi-final', final: 'Final' };
  TS.slotName = (slot) => {
    const n = slot.slice(-1);
    if (slot.startsWith('PO')) return 'Playoff ' + n;
    if (slot.startsWith('QF')) return 'Quarter-final ' + n;
    if (slot.startsWith('SF')) return 'Semi-final ' + n;
    return 'Final';
  };
  // Nutterx Technologies built the site; tapping the name opens WhatsApp.
  TS.DEV_URL = 'https://wa.me/254758891491?text=' + encodeURIComponent('Hello Nutterx Technologies');
  TS.devLink = (label = 'Nutterx Technologies') =>
    `<a class="dev-link" href="${TS.DEV_URL}" target="_blank" rel="noopener" title="Chat with Nutterx Technologies on WhatsApp">${label}</a>`;

  /**
   * In-page confirmation overlay (the app never uses browser alert/confirm/prompt).
   * Resolves true when confirmed, false when cancelled.
   * Pass requireText to make the person type a word before the button unlocks.
   */
  TS.confirm = function ({ title, message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false, requireText = '' }) {
    return new Promise((resolve) => {
      const root = document.getElementById('dialog-root');
      const previous = document.activeElement;
      root.innerHTML = `
        <div class="dialog-back" data-backdrop>
          <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" aria-describedby="dlg-msg">
            <h3 id="dlg-title">${TS.esc(title)}</h3>
            <p id="dlg-msg">${TS.esc(message)}</p>
            ${requireText ? `<label>Type <b>${TS.esc(requireText)}</b> to continue<input id="dlg-input" autocomplete="off" autocapitalize="characters"></label>` : ''}
            <div class="dialog-actions">
              <button class="btn ghost" data-dlg="cancel">${TS.esc(cancelText)}</button>
              <button class="btn ${danger ? 'danger' : 'primary'}" data-dlg="ok"${requireText ? ' disabled' : ''}>${TS.esc(confirmText)}</button>
            </div>
          </div>
        </div>`;
      const back = root.firstElementChild;
      const ok = root.querySelector('[data-dlg=ok]');
      const cancel = root.querySelector('[data-dlg=cancel]');
      const input = root.querySelector('#dlg-input');
      const done = (value) => {
        document.removeEventListener('keydown', onKey, true);
        root.innerHTML = '';
        if (previous && previous.focus) previous.focus();
        resolve(value);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); done(false); }
        if (e.key === 'Enter' && input && document.activeElement === input && !ok.disabled) done(true);
      };
      document.addEventListener('keydown', onKey, true);
      ok.addEventListener('click', () => done(true));
      cancel.addEventListener('click', () => done(false));
      back.addEventListener('click', (e) => { if (e.target === back) done(false); });
      if (input) {
        input.addEventListener('input', () => { ok.disabled = input.value.trim().toUpperCase() !== requireText.toUpperCase(); });
        input.focus();
      } else (danger ? cancel : ok).focus();
    });
  };

  TS.signed = (n) => (n > 0 ? '+' + n : String(n));
})();

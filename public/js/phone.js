// Country picker (flag + dial code + search) and WhatsApp helpers.
(function () {
  let list = [];            // [{ iso, name, dial }]
  let selected = null;      // ISO code of the chosen country
  let loading = null;
  const listeners = [];
  const MAIN = ['US', 'GB', 'RU'];
  const CARET = '<svg class="caret" viewBox="0 0 12 8" width="10" height="7" aria-hidden="true"><path d="M1 1l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---------------------------------------------------------------- data
  TS.loadCountries = function () {
    if (loading) return loading;
    loading = TS.api('/api/countries')
      .then((rows) => {
        list = rows.map(([iso, name, dial]) => ({ iso, name, dial })).sort((a, b) => a.name.localeCompare(b.name));
        if (!selected) {
          const region = ((navigator.language || '').split('-')[1] || '').toUpperCase();
          if (list.some((c) => c.iso === region)) selected = region;
        }
        listeners.forEach((fn) => fn());
        syncButton();
      })
      .catch(() => { loading = null; });
    return loading;
  };
  TS.onCountries = (fn) => listeners.push(fn);
  TS.countriesReady = () => list.length > 0;
  TS.countryByIso = (iso) => list.find((c) => c.iso === String(iso || '').toUpperCase()) || null;
  TS.countryByNumber = (num) => {
    const d = String(num || '').replace(/\D/g, '');
    let best = null;
    for (const c of list) {
      if (!d.startsWith(c.dial)) continue;
      const longer = best && c.dial.length > best.dial.length;
      const mainTie = best && c.dial.length === best.dial.length && MAIN.includes(c.iso) && !MAIN.includes(best.iso);
      if (!best || longer || mainTie) best = c;
    }
    return best;
  };

  // ---------------------------------------------------------------- display helpers
  TS.flag = (iso, cls = 'flag') => {
    if (!iso) return '<span class="flag ph"></span>';
    const f = String(iso).toLowerCase();
    return `<img class="${cls}" src="https://flagcdn.com/w40/${f}.png" srcset="https://flagcdn.com/w80/${f}.png 2x" width="22" height="16" alt="" loading="lazy">`;
  };

  TS.phoneDigits = (num) => String(num || '').replace(/\D/g, '');

  TS.formatPhone = (num, iso) => {
    const d = TS.phoneDigits(num);
    if (!d) return '';
    const c = (iso && TS.countryByIso(iso)) || TS.countryByNumber(d);
    if (c && d.startsWith(c.dial)) return `+${c.dial} ${d.slice(c.dial.length).replace(/(\d{3})(?=\d)/g, '$1 ')}`;
    return '+' + d;
  };

  // https://wa.me/<digits> opens a direct chat with that number in WhatsApp
  TS.waLink = (num, text) => `https://wa.me/${TS.phoneDigits(num)}${text ? '?text=' + encodeURIComponent(text) : ''}`;

  // ---------------------------------------------------------------- the picker
  TS.phoneFieldHtml = function () {
    return `
      <div class="phone-field">
        <label for="phone-input">WhatsApp number</label>
        <div class="phone">
          <div class="cc">
            <button type="button" class="cc-btn" id="cc-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Choose country"></button>
            <div class="cc-panel" id="cc-panel" hidden>
              <input type="search" id="cc-search" placeholder="Search country or code" autocomplete="off" spellcheck="false" aria-label="Search countries">
              <ul id="cc-list" role="listbox" aria-label="Countries"></ul>
            </div>
          </div>
          <input id="phone-input" name="phone" inputmode="tel" autocomplete="tel-national" placeholder="712 345 678">
        </div>
        <small>Pick your country, then type your number. It is shown on your team profile so opponents can message you on WhatsApp.</small>
      </div>`;
  };

  function syncButton() {
    const btn = document.getElementById('cc-btn');
    if (!btn) return;
    const c = TS.countryByIso(selected);
    btn.innerHTML = c
      ? `${TS.flag(c.iso)}<span class="cc-code">+${c.dial}</span>${CARET}`
      : `<span class="cc-code">${TS.countriesReady() ? 'Country' : 'Loading…'}</span>${CARET}`;
  }
  TS.syncCountryButton = syncButton;
  TS.selectedCountry = () => TS.countryByIso(selected);

  function renderList(query) {
    const ul = document.getElementById('cc-list');
    if (!ul) return;
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    const rows = list.filter((c) => !q || c.name.toLowerCase().includes(q) || c.iso.toLowerCase() === q || c.dial.startsWith(q));
    ul.innerHTML = rows.length
      ? rows.map((c) => `<li role="option" class="cc-item${c.iso === selected ? ' sel' : ''}" data-iso="${c.iso}" aria-selected="${c.iso === selected}">${TS.flag(c.iso)}<span class="cn">${TS.esc(c.name)}</span><span class="cd">+${c.dial}</span></li>`).join('')
      : '<li class="cc-none">No country found</li>';
  }

  function openPanel() {
    const panel = document.getElementById('cc-panel');
    if (!panel || !TS.countriesReady()) return;
    panel.hidden = false;
    document.getElementById('cc-btn').setAttribute('aria-expanded', 'true');
    const search = document.getElementById('cc-search');
    search.value = '';
    renderList('');
    search.focus();
    const sel = panel.querySelector('.cc-item.sel');
    if (sel) sel.scrollIntoView({ block: 'center' });
  }

  function closePanel(focusButton) {
    const panel = document.getElementById('cc-panel');
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    const btn = document.getElementById('cc-btn');
    btn.setAttribute('aria-expanded', 'false');
    if (focusButton) btn.focus();
  }

  function pick(iso) {
    selected = iso;
    syncButton();
    closePanel(false);
    const input = document.getElementById('phone-input');
    if (input) input.focus();
  }

  // pasting a full number such as +44 7700 900123 picks the country by itself
  function handlePhoneInput(input) {
    const v = input.value;
    if (!v.trim().startsWith('+')) return;
    const c = TS.countryByNumber(v);
    if (!c) return;
    selected = c.iso;
    const digits = TS.phoneDigits(v);
    input.value = digits.slice(c.dial.length).replace(/^0+/, '').replace(/(\d{3})(?=\d)/g, '$1 ');
    syncButton();
  }

  /** E.164 number from the form, or null when the country or number is missing. */
  TS.readPhone = function (form) {
    const c = TS.selectedCountry();
    const national = TS.phoneDigits(form.elements.phone.value).replace(/^0+/, '');
    if (!c) return { error: 'Choose your country first, so your country code is included.' };
    if (national.length < 4) return { error: 'Enter your WhatsApp number.' };
    return { number: '+' + c.dial + national, iso: c.iso };
  };

  TS.bindPhone = function () {
    document.addEventListener('click', (e) => {
      if (e.target.closest('#cc-btn')) {
        const panel = document.getElementById('cc-panel');
        if (panel && panel.hidden) openPanel(); else closePanel(true);
        return;
      }
      const item = e.target.closest('.cc-item');
      if (item) return pick(item.dataset.iso);
      if (!e.target.closest('.cc')) closePanel(false);
    });
    document.addEventListener('input', (e) => {
      if (e.target.id === 'cc-search') renderList(e.target.value);
      else if (e.target.id === 'phone-input') handlePhoneInput(e.target);
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.id !== 'cc-search') return;
      const items = Array.from(document.querySelectorAll('#cc-list .cc-item'));
      const cur = items.findIndex((x) => x.classList.contains('active'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        const next = e.key === 'ArrowDown' ? (cur + 1) % items.length : (cur - 1 + items.length) % items.length;
        items.forEach((x, i) => x.classList.toggle('active', i === next));
        items[next].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const target = items[cur] || items[0];
        if (target) pick(target.dataset.iso);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePanel(true);
      }
    }, true);
  };
})();

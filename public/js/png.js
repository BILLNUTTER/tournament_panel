// Draws a table to a canvas and downloads it as a PNG.
// Every download picks a different colour palette AND a different design (header style, row style,
// qualification markers, decoration), and never repeats the previous download's combination.
// Every image carries a faint "Nutterx Technologies" watermark.
(function () {
  const FONT = '"Instrument Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const DISPLAY = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif';

  // ---------------------------------------------------------------- palettes
  // head/head2: header colours (always dark enough for white text), page/rowA/rowB: table surface,
  // text colours are chosen for strong contrast on that surface.
  const PALETTES = [
    { id: 'pitch', dark: false, page: '#fbf9f3', head: '#0f3b2c', head2: '#14603f', accent: '#d62839', accent2: '#f2b632', rowA: '#ffffff', rowB: '#f3f1e9', line: '#dfe3d6', text: '#1a2b22', strong: '#08140e', muted: '#7d968a', win: '#0e8f62', name: '#ffd77a' },
    { id: 'royal', dark: false, page: '#f5f8fe', head: '#12306b', head2: '#1f4fa8', accent: '#f2b632', accent2: '#e63946', rowA: '#ffffff', rowB: '#eaf0fb', line: '#d5def0', text: '#18284d', strong: '#0a1633', muted: '#7d8db3', win: '#0e8f62', name: '#ffd77a' },
    { id: 'crimson', dark: false, page: '#fff8f5', head: '#6e0f1e', head2: '#a3182c', accent: '#f2b632', accent2: '#ffffff', rowA: '#ffffff', rowB: '#fbeeea', line: '#f0d6d0', text: '#33191c', strong: '#1c0a0d', muted: '#a07a7e', win: '#0e8f62', name: '#ffd9a0' },
    { id: 'sunset', dark: false, page: '#fffaf2', head: '#a84300', head2: '#d9650b', accent: '#ffd166', accent2: '#7a2e00', rowA: '#ffffff', rowB: '#fff0dc', line: '#f3dcc0', text: '#3b2410', strong: '#1f1206', muted: '#a58a6e', win: '#0e8f62', name: '#fff0c2' },
    { id: 'teal', dark: false, page: '#f2fbf9', head: '#08525a', head2: '#0f7f86', accent: '#ff7a59', accent2: '#ffd166', rowA: '#ffffff', rowB: '#e4f4f1', line: '#cde6e2', text: '#10312f', strong: '#061b1a', muted: '#6f9a96', win: '#0e8f62', name: '#bff5ee' },
    { id: 'gold', dark: false, page: '#fffdf4', head: '#1b1b1b', head2: '#3a3a3a', accent: '#d4a017', accent2: '#f4d56a', rowA: '#ffffff', rowB: '#faf3da', line: '#eadfb5', text: '#2a2410', strong: '#141006', muted: '#9a9068', win: '#0e8f62', name: '#f4d56a' },
    { id: 'rose', dark: false, page: '#fff6fa', head: '#7a1650', head2: '#b02a78', accent: '#ffb3d6', accent2: '#ffd166', rowA: '#ffffff', rowB: '#fbe8f1', line: '#f1cfe0', text: '#35172a', strong: '#1d0a16', muted: '#a27890', win: '#0e8f62', name: '#ffd1e8' },
    { id: 'forest', dark: false, page: '#f6f8f1', head: '#24401c', head2: '#3d6b2a', accent: '#e8b923', accent2: '#c0392b', rowA: '#ffffff', rowB: '#ecf1e1', line: '#d7dfc7', text: '#1f2d18', strong: '#0f180b', muted: '#7f9370', win: '#0e8f62', name: '#f2e08a' },
    { id: 'midnight', dark: true, page: '#0d1626', head: '#1c3a78', head2: '#2b58b8', accent: '#5ee1c0', accent2: '#ffd166', rowA: '#131f36', rowB: '#192945', line: '#26385c', text: '#e9efff', strong: '#ffffff', muted: '#8a9bc4', win: '#5ee1a0', name: '#9ff0dc' },
    { id: 'violet', dark: true, page: '#150d29', head: '#4a2490', head2: '#7a3fd1', accent: '#ffcf5c', accent2: '#ff7ab6', rowA: '#1f1440', rowB: '#271a52', line: '#38256b', text: '#f3ecff', strong: '#ffffff', muted: '#a592cf', win: '#5ee1a0', name: '#ffe39a' },
    { id: 'charcoal', dark: true, page: '#101110', head: '#262826', head2: '#3a3d3a', accent: '#c6f432', accent2: '#ffffff', rowA: '#181a18', rowB: '#202320', line: '#30342f', text: '#eef2ec', strong: '#ffffff', muted: '#8d968b', win: '#9be564', name: '#c6f432' },
    { id: 'ocean', dark: true, page: '#06222b', head: '#0b4a5c', head2: '#0f7f94', accent: '#ffb347', accent2: '#7be0ff', rowA: '#0c313d', rowB: '#103c4a', line: '#1b5566', text: '#e6f7fb', strong: '#ffffff', muted: '#80b2c0', win: '#5ee1a0', name: '#a8ecff' },
  ];
  const ZONE_LIGHT = { direct: '#1fbf8a', alive: '#1fbf8a', playoff: '#f5a623', out: '#ec5566', champ: '#e0a100' };
  const ZONE_DARK = { direct: '#2fe39b', alive: '#2fe39b', playoff: '#ffc24b', out: '#ff6b7d', champ: '#ffd24a' };

  const HEADERS = ['band', 'center', 'card', 'slant'];
  const ROWS = ['zebra', 'cards', 'lines'];
  const ZONES = ['bar', 'tint', 'dot'];
  const DECOS = ['candy', 'stripes', 'dots', 'zigzag', 'wave', 'line'];
  const ORNAMENTS = ['none', 'stars', 'rings', 'pitch'];

  const rnd = (n) => Math.floor(Math.random() * n);
  const pickOf = (arr) => arr[rnd(arr.length)];
  const key = (t) => [t.palette.id, t.header, t.rows, t.zones, t.deco, t.ornament].join('|');

  /** Random theme that differs from the previous download (palette and overall combination). */
  TS.pickPngTheme = function () {
    let last = null;
    try { last = JSON.parse(localStorage.getItem('ts_png_last') || 'null'); } catch (e) { /* ignore */ }
    let theme;
    for (let i = 0; i < 50; i++) {
      theme = {
        palette: pickOf(PALETTES), header: pickOf(HEADERS), rows: pickOf(ROWS), zones: pickOf(ZONES),
        deco: pickOf(DECOS), ornament: pickOf(ORNAMENTS),
      };
      if (!last || (theme.palette.id !== last.palette && key(theme) !== last.key)) break;
    }
    try { localStorage.setItem('ts_png_last', JSON.stringify({ palette: theme.palette.id, key: key(theme) })); } catch (e) { /* ignore */ }
    return theme;
  };
  TS.pngPalettes = PALETTES;

  // ---------------------------------------------------------------- helpers
  function cellText(c) {
    if (c === null || c === undefined) return '';
    if (typeof c === 'object') return c.team && c.code ? `${c.t} (${c.code})` : String(c.t ?? '');
    return String(c);
  }

  function fit(ctx, str, max) {
    if (ctx.measureText(str).width <= max) return str;
    let s = str;
    while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s + '…';
  }

  function drawCell(ctx, str, x, y, w, h, align) {
    const pad = 16;
    ctx.textBaseline = 'middle';
    const text = fit(ctx, str, w - pad * 2);
    if (align === 'left') { ctx.textAlign = 'left'; ctx.fillText(text, x + pad, y + h / 2 + 1); }
    else if (align === 'right') { ctx.textAlign = 'right'; ctx.fillText(text, x + w - pad, y + h / 2 + 1); }
    else { ctx.textAlign = 'center'; ctx.fillText(text, x + w / 2, y + h / 2 + 1); }
  }

  function rr(ctx, x, y, w, h, r) {
    const k = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + k, y);
    ctx.arcTo(x + w, y, x + w, y + h, k);
    ctx.arcTo(x + w, y + h, x, y + h, k);
    ctx.arcTo(x, y + h, x, y, k);
    ctx.arcTo(x, y, x + w, y, k);
    ctx.closePath();
  }

  function star(ctx, cx, cy, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 ? r * 0.45 : r;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
  }

  // ---------------------------------------------------------------- header decorations
  function decoration(ctx, kind, x, y, w, P) {
    ctx.save();
    if (kind === 'candy' || kind === 'stripes') {
      ctx.fillStyle = kind === 'candy' ? '#ffffff' : P.accent2;
      ctx.fillRect(x, y, w, 7);
      ctx.fillStyle = P.accent;
      for (let sx = x - 10; sx < x + w + 10; sx += 24) {
        ctx.beginPath();
        ctx.moveTo(sx, y); ctx.lineTo(sx + 12, y); ctx.lineTo(sx + 6, y + 7); ctx.lineTo(sx - 6, y + 7);
        ctx.closePath(); ctx.fill();
      }
    } else if (kind === 'dots') {
      ctx.fillStyle = P.accent;
      ctx.fillRect(x, y, w, 3);
      for (let sx = x + 10, i = 0; sx < x + w; sx += 20, i++) {
        ctx.fillStyle = i % 2 ? P.accent2 : P.accent;
        ctx.beginPath(); ctx.arc(sx, y + 6, 4.5, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'zigzag') {
      ctx.fillStyle = P.accent;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let sx = x; sx < x + w + 16; sx += 16) { ctx.lineTo(sx + 8, y + 10); ctx.lineTo(sx + 16, y); }
      ctx.lineTo(x + w + 16, y - 4); ctx.lineTo(x, y - 4);
      ctx.closePath(); ctx.fill();
    } else if (kind === 'wave') {
      ctx.fillStyle = P.accent;
      ctx.beginPath();
      ctx.moveTo(x, y - 2);
      for (let sx = 0; sx <= w; sx += 6) ctx.lineTo(x + sx, y + 5 + Math.sin(sx / 18) * 4);
      ctx.lineTo(x + w, y - 2);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.fillStyle = P.accent;
      ctx.fillRect(x, y, w, 6);
    }
    ctx.restore();
  }

  function ornaments(ctx, kind, W, bandH, P) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    if (kind === 'stars') {
      [[W - 70, 44, 11], [W - 130, 92, 7], [W - 210, 50, 5], [W - 300, 100, 8], [W - 400, 40, 4]].forEach(([x, y, r]) => star(ctx, x, y, r));
    } else if (kind === 'rings') {
      ctx.lineWidth = 3;
      [90, 150, 210].forEach((r) => { ctx.beginPath(); ctx.arc(W - 40, bandH / 2, r, 0, Math.PI * 2); ctx.stroke(); });
    } else if (kind === 'pitch') {
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(W - 150, bandH / 2, 70, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(W - 150, 0); ctx.lineTo(W - 150, bandH); ctx.stroke();
      ctx.strokeRect(W - 40, bandH / 2 - 55, 60, 110);
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------- the picture
  TS.renderTableCanvas = function (def, tournamentName, themeIn) {
    const T = themeIn || TS.pickPngTheme();
    const P = T.palette;
    const Z = P.dark ? ZONE_DARK : ZONE_LIGHT;
    const zoneOf = (c) => (c === '#35e0a1' ? Z.direct : c === '#ffc24b' ? Z.playoff : c === '#ff6f7d' ? Z.out : c === '#f2b632' ? Z.champ : c);

    const SC = 2, PAD = 40, HEAD_H = 156, TH = 46, RH = 50, FOOT = 74;
    const cards = T.rows === 'cards';
    const pitch = cards ? RH + 8 : RH;
    const tableW = def.columns.reduce((a, c) => a + c.w, 0);
    const W = Math.max(tableW + PAD * 2, 840);
    const tx = Math.round((W - tableW) / 2);
    const legendH = def.legend && def.legend.length ? 52 : 0;
    const noteH = def.note ? 38 : 0;
    const H = HEAD_H + TH + def.rows.length * pitch + legendH + noteH + FOOT + (cards ? 6 : 0);
    const center = T.header === 'center';

    const cv = document.createElement('canvas');
    cv.width = W * SC;
    cv.height = H * SC;
    const ctx = cv.getContext('2d');
    ctx.scale(SC, SC);

    // page
    if (P.dark) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, P.page); g.addColorStop(1, P.rowA);
      ctx.fillStyle = g;
    } else ctx.fillStyle = P.page;
    ctx.fillRect(0, 0, W, H);

    // ---- header
    const bandH = HEAD_H - 24;
    const hg = ctx.createLinearGradient(0, 0, W, 0);
    hg.addColorStop(0, P.head); hg.addColorStop(1, P.head2);
    ctx.fillStyle = hg;
    let textX = PAD, textRight = W - PAD;
    if (T.header === 'card') {
      rr(ctx, 22, 14, W - 44, bandH - 2, 20); ctx.fill();
      textX = PAD + 8; textRight = W - PAD - 8;
      ctx.save(); rr(ctx, 22, 14, W - 44, bandH - 2, 20); ctx.clip();
      ornaments(ctx, T.ornament, W, bandH, P);
      decoration(ctx, 'line', 22, bandH + 2, W - 44, P);
      ctx.restore();
    } else if (T.header === 'slant') {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, bandH - 10); ctx.lineTo(0, bandH + 6); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, bandH - 10); ctx.lineTo(0, bandH + 6); ctx.closePath(); ctx.clip();
      ornaments(ctx, T.ornament, W, bandH, P);
      ctx.restore();
      ctx.strokeStyle = P.accent; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, bandH + 9); ctx.lineTo(W, bandH - 7); ctx.stroke();
    } else {
      ctx.fillRect(0, 0, W, bandH);
      ornaments(ctx, T.ornament, W, bandH, P);
      decoration(ctx, T.deco, 0, bandH, W, P);
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('Developed by Nutterx Technologies', textRight, 46);

    const tAlign = center ? 'center' : 'left';
    const tX = center ? W / 2 : textX;
    ctx.textAlign = tAlign;
    ctx.fillStyle = P.name;
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText(fit(ctx, tournamentName || '', W - PAD * 2 - (center ? 0 : 300)), tX, center ? 40 : 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 50px ${DISPLAY}`;
    ctx.fillText(fit(ctx, T.rows === 'lines' ? def.title.toUpperCase() : def.title, W - PAD * 2), tX, 98);
    ctx.fillStyle = 'rgba(255,255,255,.82)';
    ctx.font = `500 16px ${FONT}`;
    ctx.fillText(fit(ctx, def.subtitle || '', W - PAD * 2), tX, 124);

    // ---- column headings
    const top = HEAD_H;
    let y = top;
    const lineHead = T.rows === 'lines';
    if (lineHead) {
      ctx.fillStyle = P.accent;
      ctx.fillRect(tx, y + TH - 3, tableW, 3);
    } else {
      const g2 = ctx.createLinearGradient(tx, 0, tx + tableW, 0);
      g2.addColorStop(0, P.head); g2.addColorStop(1, P.head2);
      ctx.fillStyle = g2;
      if (cards) { rr(ctx, tx, y, tableW, TH, 12); ctx.fill(); } else ctx.fillRect(tx, y, tableW, TH);
    }
    let x = tx;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillStyle = lineHead ? (P.dark ? '#ffffff' : P.head) : '#ffffff';
    for (const c of def.columns) {
      drawCell(ctx, c.label, x, y, c.w, TH, c.align || 'center');
      x += c.w;
    }
    y += TH;
    if (cards) y += 6;
    const bodyTop = y;

    // ---- rows
    const tintAlpha = P.dark ? ['26', '3a'] : ['1c', '30'];
    def.rows.forEach((r, i) => {
      const odd = i % 2 === 1;
      const zc = r.zone ? Z[r.zone] : null;
      const ry = cards ? y + 3 : y;
      const rh = cards ? RH + 2 : RH;

      // background
      if (cards) {
        ctx.fillStyle = P.rowA;
        rr(ctx, tx, ry, tableW, rh, 11); ctx.fill();
        ctx.strokeStyle = P.line; ctx.lineWidth = 1; rr(ctx, tx + 0.5, ry + 0.5, tableW - 1, rh - 1, 11); ctx.stroke();
      } else if (T.rows === 'zebra') {
        ctx.fillStyle = r.zone && T.zones !== 'dot' ? P.rowA : odd ? P.rowB : P.rowA;
        ctx.fillRect(tx, y, tableW, RH);
      } else if (odd) {
        ctx.fillStyle = P.rowB; ctx.globalAlpha = 0.55; ctx.fillRect(tx, y, tableW, RH); ctx.globalAlpha = 1;
      }

      // zone marking
      if (zc) {
        if (T.zones === 'bar' || T.zones === 'tint') {
          ctx.save();
          if (cards) { rr(ctx, tx, ry, tableW, rh, 11); ctx.clip(); }
          ctx.fillStyle = zc + (T.zones === 'tint' ? tintAlpha[1] : tintAlpha[odd ? 1 : 0]);
          ctx.fillRect(tx, ry, tableW, rh);
          if (T.zones === 'bar') { ctx.fillStyle = zc; ctx.fillRect(tx, ry, 7, rh); }
          ctx.restore();
        }
      }
      if (!cards) {
        ctx.fillStyle = P.line;
        ctx.fillRect(tx, y + RH - 1, tableW, 1);
      }

      // cells
      x = tx;
      def.columns.forEach((c, ci) => {
        const cell = r.cells[ci];
        const cls = cell && typeof cell === 'object' ? cell.cls || '' : '';
        const tbd = cls.includes('tbd');
        const win = cls.includes('winner');
        let colX = x;
        if (ci === 0 && zc && T.zones === 'tint') {
          ctx.fillStyle = zc;
          ctx.beginPath(); ctx.arc(x + c.w / 2, ry + rh / 2, 16, 0, Math.PI * 2); ctx.fill();
        }
        if (ci === 0 && zc && T.zones === 'dot') {
          ctx.fillStyle = zc;
          ctx.beginPath(); ctx.arc(x + 14, ry + rh / 2, 6, 0, Math.PI * 2); ctx.fill();
          colX = x + 6;
        }
        const onCircle = ci === 0 && zc && T.zones === 'tint';
        ctx.font = `${tbd ? 'italic ' : ''}${c.bold || win || onCircle ? 800 : c.strong ? 700 : 600} 18px ${FONT}`;
        ctx.fillStyle = onCircle ? '#07140e' : tbd ? P.muted : win ? P.win : c.strong || c.bold ? P.strong : P.text;
        drawCell(ctx, cellText(cell), colX, ry, c.w - (colX - x), rh, c.align || 'center');
        x += c.w;
      });
      y += pitch;
    });

    // table edge
    if (T.rows === 'zebra') {
      ctx.strokeStyle = P.head; ctx.lineWidth = 2;
      ctx.strokeRect(tx, top, tableW, y - top);
    } else if (T.rows === 'lines') {
      ctx.fillStyle = P.head; ctx.fillRect(tx, y, tableW, 2);
    }
    if (cards) y += 6;

    // legend
    if (legendH) {
      let lx = tx;
      const ly = y + 30;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 15px ${FONT}`;
      for (const item of def.legend) {
        ctx.fillStyle = zoneOf(item.color);
        if (T.zones === 'tint' || T.zones === 'dot') { ctx.beginPath(); ctx.arc(lx + 7, ly, 7, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(lx, ly - 7, 14, 14);
        ctx.fillStyle = P.text;
        ctx.fillText(item.label, lx + 22, ly);
        lx += 22 + ctx.measureText(item.label).width + 34;
      }
      y += legendH;
    }

    if (noteH) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = P.muted;
      ctx.font = `italic 600 14px ${FONT}`;
      ctx.fillText(fit(ctx, def.note, tableW), tx, y + 24);
      y += noteH;
    }

    // footer
    ctx.fillStyle = P.line;
    ctx.fillRect(tx, y + 14, tableW, 1);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = P.dark ? P.accent : P.head;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText('Nutterx Technologies', tx, y + 46);
    ctx.textAlign = 'right';
    ctx.fillStyle = P.muted;
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText('Generated ' + new Date().toLocaleString(), tx + tableW, y + 46);

    // faint diagonal watermark across the whole image
    ctx.save();
    ctx.globalAlpha = P.dark ? 0.05 : 0.045;
    ctx.fillStyle = P.dark ? '#ffffff' : P.head;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 40px ${DISPLAY}`;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 9);
    const diag = Math.hypot(W, H);
    let row = 0;
    for (let yy = -diag; yy < diag; yy += 150, row++) {
      for (let xx = -diag + (row % 2) * 250; xx < diag; xx += 500) ctx.fillText('NUTTERX TECHNOLOGIES', xx, yy);
    }
    ctx.restore();
    return cv;
  };

  TS.downloadPng = function (def, tournamentName) {
    const cv = TS.renderTableCanvas(def, tournamentName);
    cv.toBlob((blob) => {
      if (!blob) return TS.toast('Could not create the image.', 'err');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${TS.slug(tournamentName || 'tournament')}-${TS.slug(def.title)}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, 'image/png');
  };
})();

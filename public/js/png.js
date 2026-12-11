// Draws a table to a canvas and downloads it as a PNG with the Nutterx Technologies watermark.
(function () {
  const FONT = '"Instrument Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const DISPLAY = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
  const ZONE = { direct: '#35e0a1', playoff: '#ffc24b', out: '#ff6f7d' };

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

  TS.downloadPng = function (def, tournamentName) {
    const SC = 2, PAD = 40, HEAD_H = 156, TH = 46, RH = 50, FOOT = 74;
    const tableW = def.columns.reduce((a, c) => a + c.w, 0);
    const W = Math.max(tableW + PAD * 2, 840);
    const tx = Math.round((W - tableW) / 2);
    const legendH = def.legend && def.legend.length ? 52 : 0;
    const H = HEAD_H + TH + def.rows.length * RH + legendH + FOOT;

    const cv = document.createElement('canvas');
    cv.width = W * SC;
    cv.height = H * SC;
    const ctx = cv.getContext('2d');
    ctx.scale(SC, SC);

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#101c4a');
    bg.addColorStop(1, '#070d28');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // header band
    ctx.fillStyle = '#16255e';
    ctx.fillRect(0, 0, W, HEAD_H - 24);
    ctx.fillStyle = '#5b7cff';
    ctx.fillRect(0, HEAD_H - 24, W, 5);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#c9d4ff';
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('Developed by Nutterx Technologies', W - PAD, 46);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#9fb2ff';
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText(fit(ctx, tournamentName || '', W - PAD * 2 - 300), PAD, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 50px ${DISPLAY}`;
    ctx.fillText(fit(ctx, def.title, W - PAD * 2), PAD, 98);
    ctx.fillStyle = '#9aa8d6';
    ctx.font = `500 16px ${FONT}`;
    ctx.fillText(fit(ctx, def.subtitle || '', W - PAD * 2), PAD, 124);

    // column headings
    let y = HEAD_H;
    ctx.fillStyle = '#1b2c6e';
    ctx.fillRect(tx, y, tableW, TH);
    let x = tx;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillStyle = '#b8c4f0';
    for (const c of def.columns) {
      drawCell(ctx, c.label, x, y, c.w, TH, c.align || 'center');
      x += c.w;
    }
    y += TH;

    // rows
    def.rows.forEach((r, i) => {
      ctx.fillStyle = i % 2 ? '#111d52' : '#0d1745';
      ctx.fillRect(tx, y, tableW, RH);
      if (r.zone) {
        ctx.fillStyle = ZONE[r.zone] + '22';
        ctx.fillRect(tx, y, tableW, RH);
        ctx.fillStyle = ZONE[r.zone];
        ctx.fillRect(tx, y, 6, RH);
      }
      x = tx;
      def.columns.forEach((c, ci) => {
        const cell = r.cells[ci];
        const muted = cell && typeof cell === 'object' && cell.cls && cell.cls.includes('tbd');
        ctx.font = `${c.bold ? 800 : 500} 18px ${FONT}`;
        ctx.fillStyle = muted ? '#7684b8' : c.strong ? '#ffffff' : '#e6ebff';
        drawCell(ctx, cellText(cell), x, y, c.w, RH, c.align || 'center');
        x += c.w;
      });
      y += RH;
    });

    // legend
    if (legendH) {
      let lx = tx;
      const ly = y + 30;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `500 15px ${FONT}`;
      for (const item of def.legend) {
        ctx.fillStyle = item.color;
        ctx.fillRect(lx, ly - 7, 14, 14);
        ctx.fillStyle = '#c9d4ff';
        ctx.fillText(item.label, lx + 22, ly);
        lx += 22 + ctx.measureText(item.label).width + 34;
      }
      y += legendH;
    }

    // footer
    ctx.fillStyle = '#2a3b86';
    ctx.fillRect(tx, y + 14, tableW, 1);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText('Nutterx Technologies', tx, y + 46);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9aa8d6';
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText('Generated ' + new Date().toLocaleString(), tx + tableW, y + 46);

    // diagonal watermark across the whole image
    ctx.save();
    ctx.globalAlpha = 0.032;
    ctx.fillStyle = '#ffffff';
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

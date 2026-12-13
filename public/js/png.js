// Draws a table to a canvas and downloads it as a PNG: milky-white page, navy header,
// dark readable text and a faint "Nutterx Technologies" watermark.
(function () {
  const FONT = '"Instrument Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const DISPLAY = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
  const C = {
    page: '#fbf9f3',        // milky background
    navy: '#0f3b2c',        // header band + table border (deep pitch green)
    navyHead: '#14503a',    // column heads
    blue: '#d62839',        // candy-cane strip (red)
    rowA: '#ffffff',
    rowB: '#f3f1e9',
    line: '#dfe3d6',
    text: '#1a2b22',
    strong: '#08140e',
    muted: '#7d968a',
    win: '#0e8f62',
    sub: '#d6ebdf',
    foot: '#6b8277',
  };
  const ZONE = { direct: '#1fbf8a', playoff: '#f5a623', out: '#ec5566' };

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

  TS.renderTableCanvas = function (def, tournamentName) {
    const SC = 2, PAD = 40, HEAD_H = 156, TH = 46, RH = 50, FOOT = 74;
    const tableW = def.columns.reduce((a, c) => a + c.w, 0);
    const W = Math.max(tableW + PAD * 2, 840);
    const tx = Math.round((W - tableW) / 2);
    const legendH = def.legend && def.legend.length ? 52 : 0;
    const noteH = def.note ? 38 : 0;
    const H = HEAD_H + TH + def.rows.length * RH + legendH + noteH + FOOT;

    const cv = document.createElement('canvas');
    cv.width = W * SC;
    cv.height = H * SC;
    const ctx = cv.getContext('2d');
    ctx.scale(SC, SC);

    // milky page
    ctx.fillStyle = C.page;
    ctx.fillRect(0, 0, W, H);

    // header band (navy) with accent strip
    ctx.fillStyle = C.navy;
    ctx.fillRect(0, 0, W, HEAD_H - 24);
    // candy-cane strip under the header
    ctx.fillStyle = '#fff8ec';
    ctx.fillRect(0, HEAD_H - 24, W, 6);
    ctx.fillStyle = C.blue;
    for (let sx = -10; sx < W + 10; sx += 24) {
      ctx.beginPath();
      ctx.moveTo(sx, HEAD_H - 24);
      ctx.lineTo(sx + 12, HEAD_H - 24);
      ctx.lineTo(sx + 6, HEAD_H - 18);
      ctx.lineTo(sx - 6, HEAD_H - 18);
      ctx.closePath();
      ctx.fill();
    }

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillStyle = C.sub;
    ctx.font = `600 15px ${FONT}`;
    ctx.fillText('Developed by Nutterx Technologies', W - PAD, 46);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd77a';
    ctx.font = `700 17px ${FONT}`;
    ctx.fillText(fit(ctx, tournamentName || '', W - PAD * 2 - 300), PAD, 46);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 50px ${DISPLAY}`;
    ctx.fillText(fit(ctx, def.title, W - PAD * 2), PAD, 98);
    ctx.fillStyle = C.sub;
    ctx.font = `500 16px ${FONT}`;
    ctx.fillText(fit(ctx, def.subtitle || '', W - PAD * 2), PAD, 124);

    // column headings (navy)
    const top = HEAD_H;
    let y = top;
    ctx.fillStyle = C.navyHead;
    ctx.fillRect(tx, y, tableW, TH);
    let x = tx;
    ctx.font = `700 14px ${FONT}`;
    ctx.fillStyle = '#ffffff';
    for (const c of def.columns) {
      drawCell(ctx, c.label, x, y, c.w, TH, c.align || 'center');
      x += c.w;
    }
    y += TH;

    // rows
    def.rows.forEach((r, i) => {
      ctx.fillStyle = r.zone ? C.rowA : i % 2 ? C.rowB : C.rowA;
      ctx.fillRect(tx, y, tableW, RH);
      if (r.zone) {
        // soft tint over white, slightly stronger on alternate rows so the stripes stay readable
        ctx.fillStyle = ZONE[r.zone] + (i % 2 ? '30' : '1c');
        ctx.fillRect(tx, y, tableW, RH);
        ctx.fillStyle = ZONE[r.zone];
        ctx.fillRect(tx, y, 7, RH);
      }
      ctx.fillStyle = C.line;
      ctx.fillRect(tx, y + RH - 1, tableW, 1);
      x = tx;
      def.columns.forEach((c, ci) => {
        const cell = r.cells[ci];
        const cls = cell && typeof cell === 'object' ? cell.cls || '' : '';
        const tbd = cls.includes('tbd');
        const win = cls.includes('winner');
        const italic = tbd ? 'italic ' : '';
        ctx.font = `${italic}${c.bold || win ? 800 : c.strong ? 700 : 600} 18px ${FONT}`;
        ctx.fillStyle = tbd ? C.muted : win ? C.win : c.strong || c.bold ? C.strong : C.text;
        drawCell(ctx, cellText(cell), x, y, c.w, RH, c.align || 'center');
        x += c.w;
      });
      y += RH;
    });

    // table edge
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 2;
    ctx.strokeRect(tx, top, tableW, y - top);

    // legend
    if (legendH) {
      let lx = tx;
      const ly = y + 30;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 15px ${FONT}`;
      for (const item of def.legend) {
        ctx.fillStyle = item.color === '#35e0a1' ? ZONE.direct : item.color === '#ffc24b' ? ZONE.playoff : item.color === '#ff6f7d' ? ZONE.out : item.color;
        ctx.fillRect(lx, ly - 7, 14, 14);
        ctx.fillStyle = C.text;
        ctx.fillText(item.label, lx + 22, ly);
        lx += 22 + ctx.measureText(item.label).width + 34;
      }
      y += legendH;
    }

    if (noteH) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.foot;
      ctx.font = `italic 600 14px ${FONT}`;
      ctx.fillText(fit(ctx, def.note, tableW), tx, y + 24);
      y += noteH;
    }

    // footer
    ctx.fillStyle = C.line;
    ctx.fillRect(tx, y + 14, tableW, 1);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.navy;
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText('Nutterx Technologies', tx, y + 46);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.foot;
    ctx.font = `500 14px ${FONT}`;
    ctx.fillText('Generated ' + new Date().toLocaleString(), tx + tableW, y + 46);

    // faint diagonal watermark across the whole image
    ctx.save();
    ctx.globalAlpha = 0.045;
    ctx.fillStyle = C.navy;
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

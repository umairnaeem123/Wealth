/* WealthLens UI — dependency-free SVG charts (line, columns, horizontal bars, segmented bar).
 * Colours are CSS custom properties, so light/dark themes and print swap without re-rendering. */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const esc = WL.fmt.esc;
  const col = (c) => 'var(--' + (c || 's1') + ')';

  /** "Nice" axis ticks covering [min, max]. */
  function ticks(min, max, count) {
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { if (min === 0) max = 1; else if (min > 0) min = 0; else max = 0; }
    const span = max - min, raw = span / Math.max(1, count || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw))), norm = raw / mag;
    const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step, out = [];
    for (let v = lo; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  const finite = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);

  function frame(el, o) {
    const W = Math.max(280, Math.round(o.width || el.clientWidth || 640)), H = o.height || 260;
    const m = { l: 54, r: 14, t: 10, b: 26 };
    return { W, H, m, iw: W - m.l - m.r, ih: H - m.t - m.b };
  }
  function legendHtml(series, square) {
    if (series.length < 2) return '';
    return '<div class="legend">' + series.map((s) => '<span><i class="' + (square ? 'sq' : '') + '" style="background:' + col(s.color) + '"></i>' + esc(s.name) + '</span>').join('') + '</div>';
  }
  function dataTable(labels, series, fmt, xTitle) {
    const f = fmt || String;
    return '<details class="data"><summary>Show data table</summary><div class="twrap scroll-y"><table><thead><tr><th>' + esc(xTitle || '') + '</th>' + series.map((s) => '<th class="n">' + esc(s.name) + '</th>').join('') + '</tr></thead><tbody>' +
      labels.map((l, i) => '<tr><td>' + esc(l) + '</td>' + series.map((s) => '<td class="n">' + esc(f(finite(s.values[i]))) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></details>';
  }
  function yAxis(fr, tk, y, fmt) {
    return tk.map((v) => '<line x1="' + fr.m.l + '" x2="' + (fr.W - fr.m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (v === 0 ? 'var(--axis)' : 'var(--grid)') + '" stroke-width="1"/>' +
      '<text x="' + (fr.m.l - 8) + '" y="' + (y(v) + 3.5) + '" text-anchor="end">' + esc(fmt(v)) + '</text>').join('');
  }
  function xLabels(fr, labels, xAt) {
    const maxLabels = Math.max(2, Math.floor(fr.iw / 58)), step = Math.max(1, Math.ceil(labels.length / maxLabels));
    let out = '';
    labels.forEach((l, i) => { if (i % step === 0 || i === labels.length - 1) { if (i === labels.length - 1 && (labels.length - 1) % step !== 0 && (labels.length - 1) % step < step / 2) return; out += '<text x="' + xAt(i) + '" y="' + (fr.H - 8) + '" text-anchor="middle">' + esc(l) + '</text>'; } });
    return out;
  }
  function attachTip(el, svg, fr, n, xAt, html, band) {
    const tip = el.querySelector('.chart-tip'), cross = svg.querySelector('.cross');
    if (!tip) return;
    function move(ev) {
      const r = svg.getBoundingClientRect(), sx = fr.W / r.width;
      const px = (ev.clientX - r.left) * sx;
      let idx = 0, best = Infinity;
      for (let i = 0; i < n; i++) { const d = Math.abs(xAt(i) - px); if (d < best) { best = d; idx = i; } }
      if (cross) { cross.setAttribute('x1', xAt(idx)); cross.setAttribute('x2', xAt(idx)); cross.style.display = ''; }
      svg.querySelectorAll('[data-i]').forEach((g) => { g.style.opacity = band && Number(g.getAttribute('data-i')) !== idx ? 0.45 : 1; });
      tip.innerHTML = html(idx); tip.style.display = 'block';
      const cw = el.clientWidth, tw = tip.offsetWidth, x = xAt(idx) / sx;
      tip.style.left = Math.max(0, Math.min(cw - tw, x + (x > cw / 2 ? -tw - 12 : 12))) + 'px';
      tip.style.top = Math.max(0, (ev.clientY - r.top) - 10 + (svg.offsetTop || 0)) + 'px';
    }
    function leave() { tip.style.display = 'none'; if (cross) cross.style.display = 'none'; svg.querySelectorAll('[data-i]').forEach((g) => (g.style.opacity = 1)); }
    svg.addEventListener('mousemove', move); svg.addEventListener('mouseleave', leave);
    svg.addEventListener('touchstart', (e) => { if (e.touches[0]) move(e.touches[0]); }, { passive: true });
  }
  const tipRows = (title, rows, fmt) => '<div class="t">' + esc(title) + '</div>' + rows.map((r) => '<div class="r"><span><i class="dot" style="background:' + col(r.color) + '"></i>' + esc(r.name) + '</span><b>' + esc(fmt(r.value)) + '</b></div>').join('');

  /** Line chart. o: { labels[], series[{name,color,values[],dashed}], fmt, axisFmt, height, xTitle, table, ref:{value,label} } */
  function line(el, o) {
    if (!el) return;
    const series = (o.series || []).filter((s) => s && s.values && s.values.length), labels = o.labels || [];
    const fmt = o.fmt || String, afmt = o.axisFmt || fmt;
    if (!series.length || !labels.length) { el.innerHTML = '<div class="muted small">Nothing to chart yet — enter some values.</div>'; return; }
    const fr = frame(el, o), n = labels.length;
    let mn = Infinity, mx = -Infinity;
    series.forEach((s) => s.values.forEach((v) => { v = finite(v); if (v < mn) mn = v; if (v > mx) mx = v; }));
    if (o.ref) { mn = Math.min(mn, o.ref.value); mx = Math.max(mx, o.ref.value); }
    if (mn > 0) mn = 0;
    const tk = ticks(mn, mx, 5), y0 = tk[0], y1 = tk[tk.length - 1];
    const y = (v) => fr.m.t + fr.ih - (finite(v) - y0) / (y1 - y0 || 1) * fr.ih;
    const xAt = (i) => fr.m.l + (n === 1 ? fr.iw / 2 : i / (n - 1) * fr.iw);
    let svg = '<svg viewBox="0 0 ' + fr.W + ' ' + fr.H + '" role="img" aria-label="' + esc(o.title || 'Line chart') + '">' + yAxis(fr, tk, y, afmt) + xLabels(fr, labels, xAt);
    if (o.ref) svg += '<line x1="' + fr.m.l + '" x2="' + (fr.W - fr.m.r) + '" y1="' + y(o.ref.value) + '" y2="' + y(o.ref.value) + '" stroke="var(--chart-ink)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="' + (fr.W - fr.m.r) + '" y="' + (y(o.ref.value) - 5) + '" text-anchor="end">' + esc(o.ref.label) + '</text>';
    svg += '<line class="cross" y1="' + fr.m.t + '" y2="' + (fr.m.t + fr.ih) + '" stroke="var(--axis)" stroke-width="1" style="display:none"/>';
    series.forEach((s) => {
      const pts = s.values.slice(0, n).map((v, i) => xAt(i).toFixed(1) + ',' + y(v).toFixed(1));
      if (o.area && series.length === 1) svg += '<polygon points="' + xAt(0) + ',' + y(Math.max(0, y0)) + ' ' + pts.join(' ') + ' ' + xAt(pts.length - 1) + ',' + y(Math.max(0, y0)) + '" fill="' + col(s.color) + '" opacity="0.10"/>';
      svg += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + col(s.color) + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"' + (s.dashed ? ' stroke-dasharray="5 4"' : '') + '/>';
      const li = pts.length - 1;
      svg += '<circle cx="' + xAt(li) + '" cy="' + y(s.values[li]) + '" r="4" fill="' + col(s.color) + '" stroke="var(--surface)" stroke-width="2"/>';
    });
    svg += '<rect x="' + fr.m.l + '" y="' + fr.m.t + '" width="' + fr.iw + '" height="' + fr.ih + '" fill="transparent"/></svg>';
    el.innerHTML = legendHtml(series) + '<div class="chart">' + svg + '<div class="chart-tip"></div></div>' + (o.table === false ? '' : dataTable(labels, series, fmt, o.xTitle));
    attachTip(el.querySelector('.chart'), el.querySelector('svg'), fr, n, xAt, (i) => tipRows((o.xTitle ? o.xTitle + ' ' : '') + labels[i], series.map((s) => ({ name: s.name, color: s.color, value: finite(s.values[i]) })), fmt));
  }

  /** Column chart, grouped or stacked. o: { labels[], series[{name,color,values[]}], stacked, fmt, axisFmt, height, xTitle, table } */
  function columns(el, o) {
    if (!el) return;
    const series = (o.series || []).filter((s) => s && s.values), labels = o.labels || [];
    const fmt = o.fmt || String, afmt = o.axisFmt || fmt;
    if (!series.length || !labels.length) { el.innerHTML = '<div class="muted small">Nothing to chart yet — enter some values.</div>'; return; }
    const fr = frame(el, o), n = labels.length, stacked = !!o.stacked;
    let mn = 0, mx = 0;
    for (let i = 0; i < n; i++) {
      if (stacked) { let p = 0, q = 0; series.forEach((s) => { const v = finite(s.values[i]); if (v >= 0) p += v; else q += v; }); mx = Math.max(mx, p); mn = Math.min(mn, q); }
      else series.forEach((s) => { const v = finite(s.values[i]); mx = Math.max(mx, v); mn = Math.min(mn, v); });
    }
    const tk = ticks(mn, mx, 5), y0 = tk[0], y1 = tk[tk.length - 1];
    const y = (v) => fr.m.t + fr.ih - (v - y0) / (y1 - y0 || 1) * fr.ih;
    const band = fr.iw / n, xAt = (i) => fr.m.l + band * (i + 0.5);
    const per = stacked ? 1 : series.length;
    const bw = Math.max(3, Math.min(24, (band * 0.72) / per - 2));
    let svg = '<svg viewBox="0 0 ' + fr.W + ' ' + fr.H + '" role="img" aria-label="' + esc(o.title || 'Bar chart') + '">' + yAxis(fr, tk, y, afmt) + xLabels(fr, labels, xAt);
    const bar = (x, top, bottom, color, roundTop) => {
      const h = Math.max(0, bottom - top); if (h < 0.5) return '';
      const r = Math.min(4, bw / 2, h);
      if (!roundTop) return '<rect x="' + x.toFixed(1) + '" y="' + top.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + color + '"/>';
      return '<path d="M' + x.toFixed(1) + ',' + bottom.toFixed(1) + ' V' + (top + r).toFixed(1) + ' Q' + x.toFixed(1) + ',' + top.toFixed(1) + ' ' + (x + r).toFixed(1) + ',' + top.toFixed(1) + ' H' + (x + bw - r).toFixed(1) + ' Q' + (x + bw).toFixed(1) + ',' + top.toFixed(1) + ' ' + (x + bw).toFixed(1) + ',' + (top + r).toFixed(1) + ' V' + bottom.toFixed(1) + ' Z" fill="' + color + '"/>';
    };
    for (let i = 0; i < n; i++) {
      svg += '<g data-i="' + i + '">';
      if (stacked) {
        let up = 0, down = 0; const x = xAt(i) - bw / 2;
        const lastPos = series.map((s) => finite(s.values[i]) > 0).lastIndexOf(true);
        series.forEach((s, si) => {
          const v = finite(s.values[i]);
          if (v > 0) { const gap = up > 0 ? 2 : 0; svg += bar(x, y(up + v), y(up) - gap, col(s.color), si === lastPos); up += v; }
          else if (v < 0) { svg += '<rect x="' + x.toFixed(1) + '" y="' + (y(down) + (down < 0 ? 2 : 0)).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, y(down + v) - y(down) - (down < 0 ? 2 : 0)).toFixed(1) + '" fill="' + col(s.color) + '"/>'; down += v; }
        });
      } else {
        const total = per * bw + (per - 1) * 2, start = xAt(i) - total / 2;
        series.forEach((s, si) => {
          const v = finite(s.values[i]), x = start + si * (bw + 2);
          if (v >= 0) svg += bar(x, y(v), y(0), col(s.color), true);
          else svg += '<rect x="' + x.toFixed(1) + '" y="' + y(0).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, y(v) - y(0)).toFixed(1) + '" fill="' + col(s.color) + '" rx="2"/>';
        });
      }
      svg += '</g>';
    }
    svg += '<rect x="' + fr.m.l + '" y="' + fr.m.t + '" width="' + fr.iw + '" height="' + fr.ih + '" fill="transparent"/></svg>';
    el.innerHTML = legendHtml(series, true) + '<div class="chart">' + svg + '<div class="chart-tip"></div></div>' + (o.table === false ? '' : dataTable(labels, series, fmt, o.xTitle));
    attachTip(el.querySelector('.chart'), el.querySelector('svg'), fr, n, xAt, (i) => {
      const rows = series.map((s) => ({ name: s.name, color: s.color, value: finite(s.values[i]) }));
      let h = tipRows(labels[i], rows, fmt);
      if (stacked && series.length > 1) h += '<div class="r" style="margin-top:4px;border-top:1px solid var(--border);padding-top:4px"><span>Total</span><b>' + esc(fmt(rows.reduce((a, r) => a + r.value, 0))) + '</b></div>';
      return h;
    }, true);
  }

  /** Horizontal bars with the value at the tip. o: { items[{label,value,color}], fmt } */
  function hbars(el, o) {
    if (!el) return;
    const items = o.items || [], fmt = o.fmt || String;
    const mx = items.reduce((m, it) => Math.max(m, Math.abs(finite(it.value))), 0);
    el.innerHTML = '<div class="hbar">' + items.map((it) => {
      const v = finite(it.value), w = mx > 0 ? Math.abs(v) / mx : 0;
      return '<div class="lab" title="' + esc(it.label) + '">' + esc(it.label) + '</div><div class="trk"><div class="bar" style="width:calc((100% - 96px) * ' + w.toFixed(4) + ');background:' + col(it.color) + (v < 0 ? ';opacity:.55' : '') + '"></div><span class="val">' + esc(fmt(v)) + '</span></div>';
    }).join('') + '</div>';
  }

  /** One whole split into parts. o: { items[{label,value,color,dark}], fmt } */
  function segbar(el, o) {
    if (!el) return;
    const items = (o.items || []).filter((it) => finite(it.value) > 0), fmt = o.fmt || String;
    const total = items.reduce((s, it) => s + finite(it.value), 0);
    if (total <= 0) { el.innerHTML = '<div class="muted small">No assets entered yet.</div>'; return; }
    const w = el.clientWidth || 400;
    el.innerHTML = '<div class="segbar" role="img" aria-label="' + esc(items.map((it) => it.label + ' ' + Math.round(it.value / total * 100) + '%').join(', ')) + '">' +
      items.map((it) => { const share = it.value / total; return '<div class="' + (it.dark ? 'dk' : '') + '" style="flex:' + share.toFixed(4) + ' 1 0;background:' + col(it.color) + '" title="' + esc(it.label + ': ' + fmt(it.value)) + '">' + (share * w > 46 ? Math.round(share * 100) + '%' : '') + '</div>'; }).join('') + '</div>' +
      '<div class="seg-legend">' + items.map((it) => '<div><i class="dot" style="background:' + col(it.color) + '"></i>' + esc(it.label) + '<b>' + esc(fmt(it.value)) + '</b></div>').join('') + '</div>';
  }

  /** Donut: one whole split into a few parts, with the total in the middle. o: { items[{label,value,color}], fmt, centerLabel, total } */
  function donut(el, o) {
    if (!el) return;
    const items = (o.items || []).filter((it) => finite(it.value) > 0), fmt = o.fmt || String;
    const total = items.reduce((s, it) => s + finite(it.value), 0);
    if (total <= 0) { el.innerHTML = '<div class="muted small">Nothing entered yet.</div>'; return; }
    const R0 = 80, r0 = 52, cx = 90, cy = 90, gap = items.length > 1 ? 0.022 : 0;
    const pt = (rad, a) => (cx + rad * Math.sin(a)).toFixed(2) + ' ' + (cy - rad * Math.cos(a)).toFixed(2);
    let a0 = 0;
    const arcs = items.map((it, i) => {
      const span = it.value / total * Math.PI * 2, s = a0 + gap / 2, e = Math.max(s + 0.002, a0 + span - gap / 2), big = e - s > Math.PI ? 1 : 0; a0 += span;
      const d = items.length === 1 ? 'M' + pt(R0, 0) + 'A' + R0 + ' ' + R0 + ' 0 1 1 ' + pt(R0, Math.PI) + 'A' + R0 + ' ' + R0 + ' 0 1 1 ' + pt(R0, 0) + 'ZM' + pt(r0, 0) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + pt(r0, Math.PI) + 'A' + r0 + ' ' + r0 + ' 0 1 0 ' + pt(r0, 0) + 'Z'
        : 'M' + pt(R0, s) + 'A' + R0 + ' ' + R0 + ' 0 ' + big + ' 1 ' + pt(R0, e) + 'L' + pt(r0, e) + 'A' + r0 + ' ' + r0 + ' 0 ' + big + ' 0 ' + pt(r0, s) + 'Z';
      return '<path data-i="' + i + '" d="' + d + '" fill="' + col(it.color) + '" fill-rule="evenodd"><title>' + esc(it.label + ': ' + fmt(it.value) + ' (' + Math.round(it.value / total * 100) + '%)') + '</title></path>';
    }).join('');
    const centre = (lab, val) => '<div class="donut-c"><span>' + esc(lab) + '</span><b>' + esc(val) + '</b></div>';
    const base = centre(o.centerLabel || 'Total', fmt(total));
    el.innerHTML = '<div class="donut"><div class="donut-ring"><svg viewBox="0 0 180 180" role="img" aria-label="' + esc(items.map((it) => it.label + ' ' + Math.round(it.value / total * 100) + '%').join(', ')) + '">' + arcs + '</svg><div class="donut-mid">' + base + '</div></div>' +
      '<div class="donut-legend">' + items.map((it, i) => '<div data-i="' + i + '"><i class="dot" style="background:' + col(it.color) + '"></i><span>' + esc(it.label) + '</span><b>' + esc(fmt(it.value)) + '</b><em>' + Math.round(it.value / total * 100) + '%</em></div>').join('') + '</div></div>';
    const mid = el.querySelector('.donut-mid'), box = el.querySelector('.donut');
    const focus = (i) => { box.querySelectorAll('[data-i]').forEach((n) => (n.style.opacity = i === null || n.getAttribute('data-i') === String(i) ? 1 : 0.35)); mid.innerHTML = i === null ? base : centre(items[i].label, fmt(items[i].value)); };
    box.addEventListener('mouseover', (ev) => { const t = ev.target.closest('[data-i]'); focus(t ? Number(t.getAttribute('data-i')) : null); });
    box.addEventListener('mouseleave', () => focus(null));
  }

  WL.charts = { line, columns, hbars, segbar, donut, ticks };
})(typeof globalThis !== 'undefined' ? globalThis : this);

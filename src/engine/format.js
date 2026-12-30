/* WealthLens engine — number formatting (pure). Loaded before the assistant and the UI. */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num } = WL.core;

  const symbol = (country) => (country === 'AU' ? 'A$' : '$');
  /** $1,234 / −$1,234. Non-finite values render as an em dash rather than a made-up number. */
  function money(v, country, decimals) {
    if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return '—';
    const x = num(v), d = decimals || 0;
    const body = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    return (x < 0 && Number(Math.abs(x).toFixed(d)) !== 0 ? '−' : '') + symbol(country) + body;
  }
  /** Compact money for tiles and axes: $1.24M, $325K, $950. */
  function compact(v, country) {
    if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return '—';
    const x = num(v), a = Math.abs(x), s = x < 0 ? '−' : '';
    let body;
    if (a >= 1e9) body = (a / 1e9).toFixed(2) + 'B';
    else if (a >= 1e6) body = (a / 1e6).toFixed(2) + 'M';
    else if (a >= 1e4) body = Math.round(a / 1e3) + 'K';
    else if (a >= 1e3) body = (a / 1e3).toFixed(1) + 'K';
    else body = String(Math.round(a));
    return s + symbol(country) + body;
  }
  function pct(v, decimals) {
    if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return '—';
    return num(v).toFixed(decimals === undefined ? 1 : decimals) + '%';
  }
  function number(v, decimals) {
    if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return '—';
    const d = decimals || 0;
    return num(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  const years = (v, d) => (v === null || v === undefined ? '—' : num(v).toFixed(d === undefined ? 1 : d) + ' yrs');
  /** Escape text for safe insertion into HTML. */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  WL.fmt = { symbol, money, compact, pct, number, years, esc };
})(typeof globalThis !== 'undefined' ? globalThis : this);

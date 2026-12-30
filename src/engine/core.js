/* WealthLens engine — core numeric helpers (pure, no DOM). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});

  /** Finite number or fallback. Strings are parsed; NaN/Infinity/null/'' become the fallback. */
  function num(v, fb) {
    if (fb === undefined) fb = 0;
    if (typeof v === 'number') return isFinite(v) ? v : fb;
    if (typeof v === 'string' && v.trim() !== '') {
      const p = parseFloat(v);
      return isFinite(p) ? p : fb;
    }
    return fb;
  }
  /** Division that returns the fallback when the divisor is zero / not finite. */
  function div(a, b, fb) {
    if (fb === undefined) fb = 0;
    if (!isFinite(a) || !isFinite(b) || Math.abs(b) < 1e-12) return fb;
    return a / b;
  }
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pos = (v) => Math.max(0, num(v));
  const bool = (v) => v === true || v === 'true' || v === 1 || v === '1';

  /** Annual percentage -> equivalent monthly rate (geometric). Rates <= -100% clamp to -100%. */
  function monthlyRate(annualPct) {
    const g = num(annualPct) / 100;
    if (g <= -1) return -1;
    return Math.pow(1 + g, 1 / 12) - 1;
  }

  /** Future value of a lump sum plus end-of-period contributions. */
  function fv(ratePerPeriod, n, pmt, pv) {
    const r = num(ratePerPeriod), N = Math.max(0, num(n));
    if (Math.abs(r) < 1e-12) return num(pv) + num(pmt) * N;
    const f = Math.pow(1 + r, N);
    return num(pv) * f + num(pmt) * (f - 1) / r;
  }

  /** Compound annual growth rate in %, or null when undefined (non-positive start / zero years). */
  function cagr(start, end, years) {
    if (!(start > 0) || !(years > 0) || !(end >= 0)) return null;
    return (Math.pow(end / start, 1 / years) - 1) * 100;
  }

  /**
   * Internal rate of return for equally spaced cash flows (index 0 = today).
   * Returns the ANNUALISED rate in % (periodsPerYear converts the periodic rate),
   * or null when the flows have no sign change (IRR undefined).
   */
  function irr(flows, periodsPerYear) {
    const ppy = periodsPerYear || 1;
    let hasPos = false, hasNeg = false;
    for (const f of flows) { if (f > 0) hasPos = true; if (f < 0) hasNeg = true; }
    if (!hasPos || !hasNeg) return null;
    const npv = (r) => {
      let s = 0, d = 1;
      for (let i = 0; i < flows.length; i++) { s += flows[i] / d; d *= (1 + r); }
      return s;
    };
    let lo = -0.9999, hi = 1;
    let fLo = npv(lo), fHi = npv(hi);
    let guard = 0;
    while (fLo * fHi > 0 && guard++ < 60) { hi = hi * 2 + 1; fHi = npv(hi); }
    if (fLo * fHi > 0) return null;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2, fMid = npv(mid);
      if (Math.abs(fMid) < 1e-9 || (hi - lo) < 1e-12) { lo = hi = mid; break; }
      if (fLo * fMid <= 0) { hi = mid; fHi = fMid; } else { lo = mid; fLo = fMid; }
    }
    const r = (lo + hi) / 2;
    return (Math.pow(1 + r, ppy) - 1) * 100;
  }

  /** Deflate a nominal amount by inflation over `years`. */
  function real(nominal, inflationPct, years) {
    const f = Math.pow(1 + num(inflationPct) / 100, num(years));
    return div(nominal, f, nominal);
  }

  /** Deep merge plain objects (arrays and scalars replaced). Returns a new object. */
  function deepMerge(base, over) {
    if (over === undefined) return clone(base);
    if (!isObj(base) || !isObj(over)) return clone(over);
    const out = {};
    for (const k of Object.keys(base)) out[k] = clone(base[k]);
    for (const k of Object.keys(over)) out[k] = isObj(out[k]) && isObj(over[k]) ? deepMerge(out[k], over[k]) : clone(over[k]);
    return out;
  }
  function isObj(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o, (k, v) => (v === Infinity ? '__INF__' : v)), (k, v) => (v === '__INF__' ? Infinity : v)); }

  WL.core = { num, div, clamp, pos, bool, monthlyRate, fv, cagr, irr, real, deepMerge, clone };
})(typeof globalThis !== 'undefined' ? globalThis : this);

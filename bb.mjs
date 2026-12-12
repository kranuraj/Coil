#!/usr/bin/env node
// Challenger "bb" (base-breakout-led): buy every liquid Stage 2 base breakout with a strong technical score
// (>= MINT of the 9 price checks), no Nifty regime gate. Exit: 2xATR stop below entry, or the first close below the
// 20-day average, else after 20 sessions. Event backtest over the last LOOKBACK sessions; compares with buying
// the same breakouts and holding 20 sessions with only the 2xATR stop (the v2 portfolio rule).
//   node bb.mjs <barsCacheDir>   -> bb.json
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import * as R from './rpci.mjs';
const CACHE = process.argv[2], LOOKBACK = 500, WINDOW = 420, LIQ = 1e8, HOLD = 20, STOP = +(process.env.BB_STOP || 2), COST = 0.002, MINT = +(process.env.BB_MINT || 7);
const load = f => JSON.parse(readFileSync(f, 'utf8')), last = a => a[a.length - 1];
const toBars = a => a.map(b => Array.isArray(b) ? { t: b[0], o: b[1], h: b[2], l: b[3], c: b[4], v: b[5] } : b);
const dkey = t => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
const bench = toBars(load(`${CACHE}/^NSEI.json`)), bIdx = new Map(bench.map((b, i) => [dkey(b.t), i])), nB = bench.length;
const d0 = dkey(bench[nB - LOOKBACK].t), split = dkey(bench[nB - Math.round(LOOKBACK * 0.3)].t);
const fns = [R.momentum, R.priceContraction, R.timeframeAlignment, null, R.institutionalCandles, R.shortTermExtension, R.longTermExtension, R.stageAnalysis, R.dowTheoryWeekly];
const T = [];
for (const f of readdirSync(CACHE)) {
  if (!f.endsWith('.json') || f === '^NSEI.json') continue;
  const b = toBars(load(`${CACHE}/${f}`)), n = b.length;
  for (let i = Math.max(260, n - LOOKBACK); i < n - 1; i++) {
    const d = dkey(b[i].t); if (d < d0 || b[i].c * b[i].v < LIQ) continue;
    let hi = -1, lo = Infinity, L = 0;
    for (let k = i - 1; k >= 0; k--) { hi = Math.max(hi, b[k].h); lo = Math.min(lo, b[k].l); if ((hi - lo) / hi > 0.30) break; L++; }
    if (L < 20) continue;
    const H = Math.max(...b.slice(i - L, i).map(x => x.h));
    if (!(b[i].c > H && b[i - 1].c <= H)) continue;
    const bi = bIdx.get(d); if (bi == null) continue;
    const win = b.slice(Math.max(0, i - WINDOW), i + 1), bwin = bench.slice(Math.max(0, bi - WINDOW), bi + 1);
    if (!R.stageAnalysis(win).pass) continue;
    const tech = fns.reduce((s, fn) => s + ((fn ? fn(win) : R.outperformance(win, bwin)).pass ? 1 : 0), 0);
    if (tech < MINT) continue;
    const c = b.map(x => x.c), atr = last(R.atr(win, 14)), stop = b[i].c - STOP * atr;
    const exitAt = (useMA) => { for (let k = i + 1; k <= Math.min(i + HOLD, n - 1); k++) {
        if (b[k].l <= stop) return [k, Math.min(stop, b[k].o)];
        if (useMA && k >= 20 && b[k].c < c.slice(k - 19, k + 1).reduce((a, x) => a + x, 0) / 20) return [k, b[k].c];
      } return i + HOLD < n ? [i + HOLD, b[i + HOLD].c] : null; };
    const row = { sym: f.slice(0, -5), d, tech };
    for (const [key, ma] of [['bb', true], ['hold', false]]) {
      const x = exitAt(ma); if (!x) continue; const [k, px] = x, be = bIdx.get(dkey(b[k].t));
      const r = px / b[i].c - 1 - COST; row[key] = { r, ex: be != null ? r - (bench[be].c / bench[bi].c - 1) : null, days: k - i };
    }
    if (row.bb || row.hold) T.push(row);
  }
}
const S = (L, key) => { const x = L.map(t => t[key]).filter(Boolean); if (!x.length) return null;
  const m = a => a.reduce((s, v) => s + v, 0) / a.length;
  // equal-weight weekly curve: average the trades entered each week, compound week by week
  const wk = {}; for (const t of L) if (t[key]) (wk[t.d.slice(0, 8) + Math.floor(+t.d.slice(8) / 7)] ??= []).push(t[key].r);
  let eq = 1, pk = 1, dd = 0; for (const k of Object.keys(wk).sort()) { eq *= 1 + m(wk[k]) / 4; pk = Math.max(pk, eq); dd = Math.min(dd, eq / pk - 1); }
  return { n: x.length, win: +(x.filter(t => t.r > 0).length / x.length * 100).toFixed(1), avg: +(m(x.map(t => t.r)) * 100).toFixed(2),
    excess: +(m(x.filter(t => t.ex != null).map(t => t.ex)) * 100).toFixed(2), beat: +(x.filter(t => t.ex > 0).length / x.length * 100).toFixed(1),
    days: +m(x.map(t => t.days)).toFixed(1), curve: +((eq - 1) * 100).toFixed(1), maxDD: +(dd * 100).toFixed(1) }; };
const oos = T.filter(t => t.d >= split);
const out = { asOf: dkey(bench[nB - 1].t), rules: { minTech: MINT, hold: HOLD, stopATR: STOP, exitMA: 20, liqCr: LIQ / 1e7, regimeGate: false }, split,
  all: { bb: S(T, 'bb'), hold: S(T, 'hold') }, unseen: { bb: S(oos, 'bb'), hold: S(oos, 'hold') }, recent: T.slice(-0).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 15).map(t => [t.sym, t.d, t.tech, t.bb ? +(t.bb.r * 100).toFixed(1) : null]) };
writeFileSync(new URL('./bb.json', import.meta.url), JSON.stringify(out));
console.log(JSON.stringify({ rules: out.rules, split, all: out.all, unseen: out.unseen }, null, 1));

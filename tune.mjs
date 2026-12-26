#!/usr/bin/env node
// Monthly self-tuning of the v6 challenger (v4 and the other profiles are never touched).
//   node tune.mjs <barsCacheDir> [--force]   -> data/v6.json (settings in use) + data/v6-log.json (every decision)
// One pass of coordinate search: try one setting change at a time on top of the current v6 settings and keep it
// only if the paper-portfolio rule (top picks, half at 20 EMA + half at 47 EMA) improves by >= MIN points on the
// objective AND the top-10% hit rate on unseen dates does not drop. Runs at most once every 28 days.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as R from './rpci.mjs';
import './v6load.mjs';
const CACHE = process.argv[2], FORCE = process.argv.includes('--force'), HERE = new URL('./', import.meta.url);
const F = new URL('./data/v6.json', HERE), LOGF = new URL('./data/v6-log.json', HERE), MIN = 1.0;
const prev = existsSync(F) ? JSON.parse(readFileSync(F, 'utf8')) : null;
if (!FORCE && prev && Date.now() - Date.parse(prev.tunedAt) < 28 * 864e5) { console.error(`tune: last run ${prev.tunedAt.slice(0, 10)}, next in ${28 - Math.floor((Date.now() - Date.parse(prev.tunedAt)) / 864e5)} days`); process.exit(0); }
const { label, ...base } = R.PROFILES.v6;
const clone = o => JSON.parse(JSON.stringify(o));
function score(cfg) {
  execFileSync(process.execPath, ['--max-old-space-size=6000', new URL('./evaluate.mjs', HERE).pathname, CACHE], { env: { ...process.env, RPCI_PROFILE: 'v6', RPCI_TAG: 'tune', RPCI_V6: JSON.stringify(cfg) }, stdio: ['ignore', 'ignore', 'ignore'] });
  const c = JSON.parse(readFileSync(new URL('./combo-tune.json', HERE))), a = JSON.parse(readFileSync(new URL('./analytics-tune.json', HERE)));
  const g = c.all.find(x => x.id === 'top|e20+e47|w15|fill'), m = a.model.candidates.find(x => x.id === a.model.chosen);
  return { J: +(g.avg + 0.5 * g.worst + 0.5 * g.maxDD).toFixed(2), avg: g.avg, worst: g.worst, maxDD: g.maxDD, hit: m.top.hit };
}
const MOVES = [
  ['ignore', v => v.includes(3) ? v.filter(x => x !== 3) : [...v, 3], 'Price Contraction in/out of score'],
  ['ignore', v => v.includes(6) ? v.filter(x => x !== 6) : [...v, 6], 'Institutional Candles in/out of score'],
  ['ignore', v => v.includes(7) ? v.filter(x => x !== 7) : [...v, 7], 'Short-term Extension in/out of score'],
  ['ignore', v => v.includes(8) ? v.filter(x => x !== 8) : [...v, 8], 'Long-term Extension in/out of score'],
  ['momentum', v => ({ ...v, rsiMin: 50 }), 'RSI floor 50'], ['momentum', v => ({ ...v, rsiMin: 60 }), 'RSI floor 60'],
  ['tf', v => ({ frames: v.frames === 'DW' ? 'DWM' : 'DW' }), 'timeframe alignment D+W vs D+W+M'],
  ['outperf', v => ({ ...v, mode: v.mode === 'any' ? 'all' : 'any' }), 'outperformance all vs either period'],
  ['instCandle', v => ({ ...v, bodyMult: v.bodyMult === 3 ? 2 : 3, closeNear: v.bodyMult === 3 ? 0 : 0.7 }), 'institutional candles looser/stricter'],
  ['pe', v => ({ ...v, max: v.max === 40 ? 60 : 40 }), 'P/E limit 40 vs 60'],
  ['dow', v => ({ ...v, pass: v.pass === 'up' ? 'notdown' : 'up' }), 'Dow theory: uptrend only vs not down'],
];
let cur = clone(base), best = score(cur); const log = [{ step: 'start', ...best }];
console.error(`tune: start J ${best.J} (avg ${best.avg}%, worst ${best.worst}%, dd ${best.maxDD}%, hit ${best.hit}%)`);
for (const [k, f, what] of MOVES) {
  const cand = clone(cur); cand[k] = f(clone(cur[k] ?? (k === 'ignore' ? [] : {}))); const s = score(cand);
  const keep = s.J >= best.J + MIN && s.hit >= best.hit - 0.3;
  log.push({ step: what, keep, ...s }); console.error(`tune: ${keep ? 'KEEP' : 'skip'} ${what}: J ${s.J} vs ${best.J} · hit ${s.hit}`);
  if (keep) { cur = cand; best = s; }
}
for (const f of ['combo-tune.json', 'analytics-tune.json', 'portfolio-tune.json', 'entry-tune.json', 'data/pf-hold-tune.json']) rmSync(new URL(f, HERE), { force: true });
const hist = existsSync(LOGF) ? JSON.parse(readFileSync(LOGF, 'utf8')) : [];
hist.push({ tunedAt: new Date().toISOString(), from: base, to: cur, result: best, steps: log });
writeFileSync(LOGF, JSON.stringify(hist, null, 1));
writeFileSync(F, JSON.stringify({ tunedAt: new Date().toISOString(), config: cur, result: best }, null, 1));
console.error(`tune: done · J ${log[0].J} -> ${best.J} · kept ${log.filter(x => x.keep).map(x => x.step).join(', ') || 'no change'}`);

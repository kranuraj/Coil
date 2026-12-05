#!/usr/bin/env node
// Data alarm: fails (exit 1) when the scan looks broken, so the workflow stops before committing bad data
// and GitHub emails the repo owner. Checks: enough stocks scanned, P/E available for most, some stocks at 9+.
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(new URL('./results.json', import.meta.url), 'utf8')).results;
const full = r.filter(x => x.total === 11).length, n9 = r.filter(x => x.total === 11 && x.score >= 9).length;
const problems = [];
if (r.length < 1500) problems.push(`only ${r.length} stocks scanned`);
if (full < r.length * 0.5) problems.push(`P/E or earnings missing for ${r.length - full} of ${r.length} stocks`);
if (n9 === 0) problems.push('no stocks at 9+');
console.log(`check: ${r.length} stocks, ${full} with all 11 checks, ${n9} at 9+`);
if (problems.length) { console.error('DATA ALARM: ' + problems.join('; ')); process.exit(1); }

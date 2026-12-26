// Loads the self-tuned v6 settings (data/v6.json, written monthly by tune.mjs) into PROFILES.v6.
// RPCI_V6 (a JSON string) overrides it — tune.mjs uses that to try candidates.
import { readFileSync, existsSync } from 'node:fs';
import * as R from './rpci.mjs';
const F = new URL('./data/v6.json', import.meta.url);
const over = process.env.RPCI_V6 ? JSON.parse(process.env.RPCI_V6) : existsSync(F) ? JSON.parse(readFileSync(F, 'utf8')).config : null;
if (over && R.PROFILES.v6) for (const [k, v] of Object.entries(over)) R.PROFILES.v6[k] = Array.isArray(v) || typeof v !== 'object' ? v : { ...R.PROFILES.v6[k], ...v };

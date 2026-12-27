// Approximate "online now": each open page pings every 30s; counts distinct visitors seen in the last 75s.
// Kept in memory (Fluid compute reuses one instance at low traffic), so it is approximate and resets on redeploy.
const seen = globalThis.__coilSeen || (globalThis.__coilSeen = new Map());
export default function handler(req, res) {
  const now = Date.now(), id = String((req.query && req.query.id) || '').slice(0, 40);
  if (id && req.query.admin !== '1') seen.set(id, now);
  for (const [k, t] of seen) if (now - t > 75000) seen.delete(k);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ online: seen.size });
}

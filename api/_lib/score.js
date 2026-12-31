import { LV, criteria, actions, VERSION } from './rules.js';

// Same method as the prototype: points x share earned x evidence multiplier, then the two caps at 69.
export function computeScore(done) {
  const has = new Set(done);
  const cs = criteria.map(c => {
    const o = { id: c.id, earned: c.earned, lv: c.lv };
    for (const a of actions) if (has.has(a.id) && a.fx[c.id]) Object.assign(o, a.fx[c.id]);
    o.got = c.pts * o.earned * LV[o.lv].m;
    return o;
  });
  const total = list => list.reduce((n, c) => n + c.got, 0);
  const raw = total(cs), share = total(cs.filter(c => c.lv !== 'self')) / raw;
  let live = Math.round(raw), cap = null;
  if (live >= 70 && share < 0.5) { live = 69; cap = 'verify'; }
  else if (live >= 70 && !has.has('visit')) { live = 69; cap = 'visit'; }
  return { version: VERSION, raw: Math.round(raw), live, cap, share, gv: cs.find(c => c.id === 'c11').lv === 'sys', cs };
}

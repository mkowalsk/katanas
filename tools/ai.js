// Équipe automatique, pour mesurer l'équilibre. Elle ne voit pas plus loin que le tour en cours :
// elle cherche la meilleure suite d'actions avec ses dés, et décide de relancer en essayant
// quelques tirages au hasard.
const K = require('../engine.js');

const cp = s => ({
  ...s,
  heroes: s.heroes.map(h => ({ ...h })),
  zones: s.zones.map(z => ({ m: z.m.map(m => ({ ...m })), ant: z.ant })),
  bag: { z: s.bag.z.slice(), a: s.bag.a.slice() },
  boss: s.boss ? { q: s.boss.q, done: { ...s.boss.done } } : null,
  dice: s.dice.map(d => ({ ...d })), stats: { ...s.stats }, ev: [],
});

// Valeur d'un état à la fin des actions du héros, avant le jeu des monstres.
function value(s) {
  if (s.over === 'win') return 1e4;
  const h = K.hero(s);
  let v = 0;
  s.zones.forEach((z, q) => { if (q > 0 && q % 2 === 0) v += z.ant ? 1.6 * 12 / s.antMax * (s.antMax - z.ant) : 30; });
  if (s.boss) v += 30 * Object.keys(s.boss.done).length;
  for (let q = 1; q <= 6; q++) {
    const m = s.zones[q].m;
    v -= 4 * m.length;
    if (m.length === 3) v -= 6; else if (m.length === 2) v -= 2;
    if (!s.calm && !process.env.IGNORE && m.filter(o => o.t === 'z').length >= (s.horde || 2)) v -= 7;   // zombies affamés : 1 chance sur 6 par tour de faire monter la jauge
    else if (!s.calm && !process.env.IGNORE && (s.horde || 2) > 1 && m.some(o => o.t === 'z')) v -= 2;
  }
  const d = K.dmgAt(s, h.pos).n;
  if (h.hp - d <= 0) v -= 28; else v -= 3 * d + (h.hp - d === 1 ? 4 : 0);
  s.heroes.forEach(x => { v += 1.5 * Math.min(x.hp, K.HP) + 0.6 * x.res; });
  const z = s.zones[h.pos];
  if (h.pos > 0 && z.ant) v += 3;
  if (s.boss && s.boss.q === h.pos) v += 5;
  return v;
}

// Actions élaguées : déplacement et soin avec le plus petit dé possible, coup de katana avec le plus petit dé qui suffit.
function moves(s) {
  const all = K.actions(s);
  const best = {};
  const out = [];
  for (const a of all) {
    const v = s.dice[a.dice[0]].v;
    if (a.k === 'move' || a.k === 'heal' || a.k === 'slash') {
      const key = a.k + ':' + (a.to ?? '') + ':' + (a.h ?? '') + ':' + (a.m ?? '');
      if (!best[key] || v < best[key].v) best[key] = { v, a };
    } else out.push(a);
  }
  return out.concat(Object.values(best).map(x => x.a));
}

function search(s, depth) {
  let best = { v: value(s), seq: [] };
  if (s.over) return best;
  const opts = moves(s);
  if (K.hero(s).role === 'costaud' && !s.boosted) K.free(s).forEach(i => { if (K.canBoost(s, i)) opts.push({ k: 'boost', i }); });
  for (const a of opts) {
    const c = cp(s);
    if (a.k === 'boost') K.boost(c, a.i); else K.act(c, a);
    const r = search(c, depth + 1);
    if (r.v > best.v) best = { v: r.v, seq: [a].concat(r.seq) };
  }
  return best;
}

function subsets(idx) {
  const out = [];
  for (let m = 1; m < 1 << idx.length; m++) out.push(idx.filter((_, j) => m >> j & 1));
  return out;
}

function playTurn(s, rng, samples = 8) {
  K.roll(s, rng);
  while (K.canReroll(s)) {
    const base = search(s, 0).v;
    const idx = s.dice.map((d, i) => d.gift ? -1 : i).filter(i => i >= 0);
    let bestSet = null, bestV = base + 0.5;
    for (const set of subsets(idx)) {
      let tot = 0;
      for (let k = 0; k < samples; k++) {
        const c = cp(s);
        set.forEach(i => { c.dice[i].v = K.d6(rng); });
        tot += search(c, 0).v;
      }
      if (tot / samples > bestV) { bestV = tot / samples; bestSet = set; }
    }
    if (!bestSet) break;
    K.reroll(s, bestSet, rng);
  }
  const plan = search(s, 0);
  for (const a of plan.seq) { if (a.k === 'boost') K.boost(s, a.i); else K.act(s, a); }
  if (!s.over) K.endTurn(s, rng);
  return s;
}

module.exports = { playTurn, value, search };

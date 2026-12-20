/* Katanas ! — moteur de jeu (sans affichage), partagé par index.html et tools/.
   L'état est un objet JSON pur : il se sauvegarde tel quel dans localStorage.
   Les règles sont écrites pour pouvoir se jouer à la main, sur un vrai plateau. */
(function (root) {
'use strict';

/* ---------- la ville ---------- */
// Lieu 0 : le Dojo, au centre, voisin de tous les quartiers. Quartiers 1 à 6 en anneau.
const ZONES = ['Dojo', 'Cimetière', 'École', 'Parc', 'Supermarché', 'Fête foraine', 'Port'];
const DOJO = 0;
const ring = q => [q === 1 ? 6 : q - 1, q === 6 ? 1 : q + 1];
const adj = (a, b) => a !== b && (a === DOJO || b === DOJO || ring(a).includes(b));
const dist = (a, b) => a === b ? 0 : adj(a, b) ? 1 : 2;
const MAXM = 3;      // monstres par quartier ; au-delà, la jauge monte
const HP = 5;        // cœurs d'un héros
const ANT = 6;       // points de vie d'une antenne, par héros (12 à 2, 18 à 3, 24 à 4)

// Jetons tirés dans un sac ; un monstre éliminé retourne dans le sac.
const BAG = { z: [2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5], a: [5, 6, 6, 7, 7, 7, 8, 8, 9] };

const ROLES = {
  rapide:    { n: 'Yuki la Rapide',   d: 'Un dé de déplacement l\u2019emmène n\u2019importe où.' },
  costaud:   { n: 'Bruno le Costaud', d: 'Une fois par tour, ajoute 1 à un dé (jusqu\u2019à 6).' },
  chanceuse: { n: 'Mila la Chanceuse', d: 'Deux relances au lieu d\u2019une.' },
  soigneur:  { n: 'Sacha le Soigneur', d: 'Ses 1, 2 et 3 rendent 2 cœurs, à lui ou à un ami au même endroit.' },
};
const ROLE_KEYS = Object.keys(ROLES);

// Jauge d'invasion (perdu quand elle est pleine), selon le niveau et le nombre de héros.
// Réglée par tools/sim.js.
const LEVELS = {
  // Équipe automatique (tools/sim.js), avec les hordes : environ 97 %, 90 % et 72 % de victoires.
  facile:   { n: 'Facile',   max: { 2: 12, 3: 11, 4: 11 } },
  normal:   { n: 'Normal',   max: { 2: 10, 3: 9,  4: 8 } },
  heroique: { n: 'Héroïque', max: { 2: 8,  3: 7,  4: 6 } },
};

// Les trois boucliers de Zorg, à briser dans l'ordre qu'on veut.
const SHIELDS = {
  huit:  { n: 'Total 8',  d: 'Deux dés qui font exactement 8.' },
  dbl:   { n: 'Double',   d: 'Deux dés pareils.' },
  suite: { n: 'Suite',    d: 'Trois dés qui se suivent, comme 3-4-5.' },
};

/* ---------- hasard ---------- */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const d6 = rng => 1 + Math.floor(rng() * 6);
function draw(s, t, rng) {
  const b = s.bag[t];
  if (!b.length) return null;
  const i = Math.floor(rng() * b.length);
  return b.splice(i, 1)[0];
}

/* ---------- partie ---------- */
function newGame(opt, rng) {
  rng = rng || Math.random;
  const n = Math.max(2, Math.min(4, opt.n || 2));
  let roles = opt.roles && opt.roles.length === n ? opt.roles.slice() : null;
  if (!roles) { const r = ROLE_KEYS.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } roles = r.slice(0, n); }
  const level = LEVELS[opt.level] ? opt.level : 'normal';
  const s = {
    n, level, max: opt.max || LEVELS[level].max[n],
    heroes: roles.map(role => ({ role, pos: DOJO, hp: HP, res: 0 })),
    zones: ZONES.map((_, q) => ({ m: [], ant: q > 0 && q % 2 === 0 ? (opt.ant || ANT * n) : 0 })),
    bag: { z: BAG.z.slice(), a: BAG.a.slice() },
    jauge: 0, boss: null, cur: 0, turn: 0,
    dice: [], rerolls: 0, boosted: false, phase: 'roll', over: null,
    stats: { ko: 0, kills: 0, overflow: 0, hungry: 0 }, ev: [],
    calm: !!opt.calm, horde: opt.horde || 2,
    rush: opt.rush, antMax: opt.ant || ANT * n,
  };
  // Départ : un zombie dans chaque quartier impair, un alien sur chaque antenne.
  for (let q = 1; q <= 6; q++) {
    const t = s.zones[q].ant ? 'a' : 'z';
    s.zones[q].m.push({ t, v: draw(s, t, rng) });
  }
  return s;
}

/* ---------- le tour d'un héros ---------- */
function hero(s) { return s.heroes[s.cur]; }
function roll(s, rng) {
  const h = hero(s);
  s.dice = [0, 1, 2].map(() => ({ v: d6(rng), used: false }));
  if (h.res) { s.dice.push({ v: h.res, used: false, gift: true }); h.res = 0; }
  s.rerolls = h.role === 'chanceuse' ? 2 : 1;
  s.boosted = false;
  s.phase = 'act';
}
const anyUsed = s => s.dice.some(d => d.used);
// On relance avant d'utiliser le moindre dé ; un dé offert ne se relance pas.
function canReroll(s) { return s.phase === 'act' && s.rerolls > 0 && !anyUsed(s); }
function reroll(s, idx, rng) {
  if (!canReroll(s)) return false;
  idx = idx.filter(i => s.dice[i] && !s.dice[i].gift);
  if (!idx.length) return false;
  idx.forEach(i => { s.dice[i].v = d6(rng); });
  s.rerolls--;
  return true;
}
function canBoost(s, i) { const d = s.dice[i]; return hero(s).role === 'costaud' && !s.boosted && d && !d.used && d.v < 6; }
function boost(s, i) { if (!canBoost(s, i)) return false; s.dice[i].v++; s.boosted = true; return true; }

const free = s => s.dice.map((d, i) => d.used ? -1 : i).filter(i => i >= 0);
const vals = (s, idx) => idx.map(i => s.dice[i].v);
const sum = a => a.reduce((x, y) => x + y, 0);
const hasAlien = (s, q) => s.zones[q].m.some(m => m.t === 'a');

/* Une action : { k, dice: [indices], ... }
   move  { to }              n'importe quel dé : un lieu voisin (la Rapide : n'importe où)
   slash { q, m }            des dés (1, 2 ou 3) dont le total ≥ chiffre du zombie
   zap   { q, m }            des dés (1, 2 ou 3) dont le total = exactement le chiffre de l'alien
   ant   { q }               un dé : l'antenne perd autant de points de vie (les dégâts restent)
   heal  { h }               un 1 ou un 2 (Soigneur : 1, 2, 3 ; au Dojo : tout dé) ; +1 cœur (Soigneur : +2)
   give  { h }               un dé à un ami au même endroit, qu'il garde pour son tour
   boss  { sh }              un bouclier de Zorg                                          */
function check(s, a) {
  if (s.phase !== 'act' || s.over) return false;
  const h = hero(s), ds = a.dice || [];
  if (!ds.length || new Set(ds).size !== ds.length) return false;
  if (ds.some(i => !s.dice[i] || s.dice[i].used)) return false;
  const v = vals(s, ds);
  switch (a.k) {
    case 'move':
      return ds.length === 1 && a.to >= 0 && a.to <= 6 && a.to !== h.pos && (h.role === 'rapide' || adj(h.pos, a.to));
    case 'slash': {
      const m = a.q === h.pos && s.zones[a.q] && s.zones[a.q].m[a.m];
      return ds.length <= 3 && !!m && m.t === 'z' && sum(v) >= m.v;
    }
    case 'zap': {
      const m = a.q === h.pos && s.zones[a.q] && s.zones[a.q].m[a.m];
      return ds.length <= 3 && !!m && m.t === 'a' && sum(v) === m.v;
    }
    case 'ant':
      return ds.length === 1 && a.q === h.pos && a.q > 0 && s.zones[a.q].ant > 0;
    case 'heal': {
      const t = s.heroes[a.h];
      if (ds.length !== 1 || !t || t.hp >= HP || t.pos !== h.pos) return false;
      if (a.h !== s.cur && h.role !== 'soigneur') return false;
      return h.pos === DOJO || v[0] <= (h.role === 'soigneur' ? 3 : 2);
    }
    case 'give': {
      const t = s.heroes[a.h];
      return ds.length === 1 && a.h !== s.cur && !!t && t.pos === h.pos && !t.res;
    }
    case 'boss': {
      const b = s.boss;
      if (!b || b.q !== h.pos || !SHIELDS[a.sh] || b.done[a.sh]) return false;
      if (a.sh === 'huit') return ds.length === 2 && v[0] + v[1] === 8;
      if (a.sh === 'dbl') return ds.length === 2 && v[0] === v[1];
      if (a.sh === 'suite') { if (ds.length !== 3) return false; const w = v.slice().sort((x, y) => x - y); return w[1] === w[0] + 1 && w[2] === w[1] + 1; }
      return false;
    }
  }
  return false;
}
function act(s, a) {
  if (!check(s, a)) return false;
  const h = hero(s);
  a.dice.forEach(i => { s.dice[i].used = true; });
  switch (a.k) {
    case 'move': ev(s, 'move', { h: s.cur, from: h.pos, to: a.to }); h.pos = a.to; break;
    case 'slash': case 'zap': {
      const m = s.zones[a.q].m.splice(a.m, 1)[0];
      s.bag[m.t].push(m.v); s.stats.kills++;
      ev(s, a.k, { q: a.q, t: m.t, v: m.v });
      break;
    }
    case 'ant': {
      const z = s.zones[a.q], v = s.dice[a.dice[0]].v;
      z.ant = Math.max(0, z.ant - v); ev(s, 'ant', { q: a.q, v, left: z.ant });
      if (!z.ant) { ev(s, 'antDown', { q: a.q }); if (!s.zones.some(x => x.ant)) { s.boss = { q: a.q, done: {} }; ev(s, 'bossIn', { q: a.q }); } }
      break;
    }
    case 'heal': { const n = h.role === 'soigneur' ? 2 : 1; s.heroes[a.h].hp = Math.min(HP, s.heroes[a.h].hp + n); ev(s, 'heal', { h: a.h, n }); break; }
    case 'give': s.heroes[a.h].res = s.dice[a.dice[0]].v; ev(s, 'give', { h: a.h, v: s.heroes[a.h].res }); break;
    case 'boss':
      s.boss.done[a.sh] = 1; ev(s, 'shield', { sh: a.sh });
      if (Object.keys(SHIELDS).every(k => s.boss.done[k])) { s.over = 'win'; s.phase = 'over'; ev(s, 'win', {}); }
      break;
  }
  return true;
}

/* Toutes les actions possibles avec les dés libres (pour l'IA et pour l'aide à l'écran). */
function combos(arr, k) {
  const out = [];
  const rec = (st, cur) => { if (cur.length === k) { out.push(cur.slice()); return; } for (let i = st; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); } };
  rec(0, []); return out;
}
function actions(s) {
  if (s.phase !== 'act' || s.over) return [];
  const h = hero(s), f = free(s), out = [];
  const push = a => { if (check(s, a)) out.push(a); };
  // Un seul dé par valeur suffit pour les actions à un dé.
  const uniq = []; const seen = {};
  f.forEach(i => { const v = s.dice[i].v; if (!seen[v]) { seen[v] = 1; uniq.push(i); } });
  for (const i of uniq) {
    for (let q = 0; q <= 6; q++) push({ k: 'move', dice: [i], to: q });
    s.heroes.forEach((_, j) => { push({ k: 'heal', dice: [i], h: j }); push({ k: 'give', dice: [i], h: j }); });
    push({ k: 'ant', dice: [i], q: h.pos });
  }
  const pairs = combos(f, 2);
  const groups = [];
  for (let k = 1; k <= 3; k++) { const sv = {}; combos(f, k).forEach(p => { const key = vals(s, p).sort().join(); if (!sv[key]) { sv[key] = 1; groups.push(p); } }); }
  s.zones[h.pos].m.forEach((m, j) => { if (m.t === 'a') groups.forEach(p => push({ k: 'zap', dice: p, q: h.pos, m: j })); });
  // Zombie : seulement les groupes sans dé de trop (enlever un dé ferait passer sous le chiffre).
  s.zones[h.pos].m.forEach((m, j) => { if (m.t === 'z') groups.forEach(p => { const t = sum(vals(s, p)); if (t >= m.v && vals(s, p).every(x => t - x < m.v)) push({ k: 'slash', dice: p, q: h.pos, m: j }); }); });
  if (s.boss && s.boss.q === h.pos) {
    pairs.forEach(p => { push({ k: 'boss', dice: p, sh: 'huit' }); push({ k: 'boss', dice: p, sh: 'dbl' }); });
    combos(f, 3).forEach(p => push({ k: 'boss', dice: p, sh: 'suite' }));
  }
  return out;
}

/* ---------- les monstres ---------- */
// Dégâts que subit un héros qui finit son tour dans le lieu q.
function dmgAt(s, q) {
  if (q === DOJO) return { n: 0, from: [] };
  const from = [];
  s.zones[q].m.forEach(m => from.push({ q, t: m.t }));
  ring(q).forEach(r => s.zones[r].m.forEach(m => { if (m.t === 'a') from.push({ q: r, t: 'a' }); }));
  let n = from.length;
  if (s.boss) { if (s.boss.q === q) { n += 2; from.push({ q, t: 'boss' }); } else if (ring(q).includes(s.boss.q)) { n += 1; from.push({ q: s.boss.q, t: 'boss' }); } }
  return { n, from };
}
function spawn(s, q, rng) {
  const z = s.zones[q];
  // Zombies affamés : s.il y a déjà une horde (2 zombies ou plus) dans ce quartier, elle attaque le Dojo (s.horde : 1 était beaucoup trop dur).
  if (!s.calm && z.m.filter(m => m.t === 'z').length >= (s.horde || 2)) { s.stats.hungry++; ev(s, 'hungry', { q }); gaugeUp(s, 1, 'hungry'); if (s.over) return; }
  const t = z.ant || (s.boss && s.boss.q === q) ? 'a' : 'z';
  if (z.m.length >= MAXM) { s.stats.overflow++; ev(s, 'spawn', { q, t, full: true }); gaugeUp(s, 1, 'full'); return; }
  const v = draw(s, t, rng);
  if (v == null) { ev(s, 'spawn', { q, t, full: true }); gaugeUp(s, 1, 'bag'); }
  else { z.m.push({ t, v }); ev(s, 'spawn', { q, t, v }); }
}
function gaugeUp(s, k, why) {
  s.jauge += k; ev(s, 'gauge', { k, why });
  if (s.jauge >= s.max && !s.over) { s.over = 'lose'; s.phase = 'over'; ev(s, 'lose', {}); }
}
// Fin du tour : 1) les monstres attaquent le héros ; 2) le dé de menace : zombies affamés, puis un nouveau monstre.
function endTurn(s, rng) {
  if (s.over) return s;
  const h = hero(s);
  s.dice = []; s.phase = 'monsters';
  const d = dmgAt(s, h.pos);
  if (d.n) {
    h.hp -= d.n; ev(s, 'hit', { h: s.cur, n: d.n, from: d.from });
    if (h.hp <= 0) {
      s.stats.ko++; ev(s, 'ko', { h: s.cur, at: h.pos });
      h.hp = HP; h.pos = DOJO; h.res = 0;
      gaugeUp(s, 2, 'ko');
      if (s.over) return s;
    }
  }
  // Un monstre par tour (s.rush : nombre de lancers quand Zorg est là, 1 par défaut ; 2 rendait le jeu injouable).
  const rolls = s.boss ? (s.rush ?? 1) : 1;
  for (let r = 0; r < rolls && !s.over; r++) spawn(s, d6(rng), rng);
  if (s.over) return s;
  s.cur = (s.cur + 1) % s.n;
  if (s.cur === 0) s.turn++;
  s.phase = 'roll';
  return s;
}

function ev(s, k, o) { s.ev.push(Object.assign({ k }, o)); }
function clone(s) { const c = JSON.parse(JSON.stringify(s)); c.ev = []; return c; }

const API = {
  ZONES, DOJO, MAXM, HP, ANT, BAG, ROLES, ROLE_KEYS, LEVELS, SHIELDS,
  ring, adj, dist, seeded, d6, newGame, hero, roll, canReroll, reroll, canBoost, boost,
  free, check, act, actions, dmgAt, endTurn, clone,
};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.K = API;
})(this);

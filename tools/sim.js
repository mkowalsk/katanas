// Équilibre : l'équipe automatique joue N parties ; on compte victoires, durée, KO, débordements.
// Usage : node tools/sim.js <héros 2-4> <parties> [facile|normal|heroique]
// Variables d'environnement : SEED (défaut 1), ROLES ex. "rapide,costaud", MAX (jauge imposée), SAMPLES (tirages pour la relance).
const K = require('../engine.js');
const AI = require('./ai.js');
const [, , nh = '2', N = '100', level = 'normal'] = process.argv;
const rng = K.seeded(+(process.env.SEED || 1));
const opt = { n: +nh, level };
if (process.env.ROLES) opt.roles = process.env.ROLES.split(',');
if (process.env.MAX) opt.max = +process.env.MAX;
if (process.env.ANT) opt.ant = +process.env.ANT;
if (process.env.RUSH) opt.rush = +process.env.RUSH;
if (process.env.CALM) opt.calm = 1;
if (process.env.HORDE) opt.horde = +process.env.HORDE;   // sans les zombies affamés
const samples = +(process.env.SAMPLES || 6);

const jd = [];
let hungry = 0, slain = 0;
let wins = 0, turns = 0, tWin = 0, ko = 0, over = 0, boss = 0, cut = 0, jEnd = 0;
const t0 = Date.now();
for (let g = 0; g < +N; g++) {
  const s = K.newGame(opt, rng);
  let k = 0;
  while (!s.over && k < 400) { AI.playTurn(s, rng, samples); k++; }
  if (!s.over) cut++;
  if (s.over === 'win') { wins++; tWin += k; }
  if (s.boss) boss++;
  jd.push(s.jauge); hungry += s.stats.hungry; slain += s.stats.kills;
  turns += k; ko += s.stats.ko; over += s.stats.overflow; jEnd += s.jauge;
}
const n = +N, p = wins / n, z = 1.96, d = 1 + z * z / n;
const c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
console.log(`${nh} héros, ${level}, jauge ${opt.max || K.LEVELS[level].max[nh]}, ${N} parties${opt.roles ? ', ' + opt.roles : ''}`
  + ` | victoires ${(100 * p).toFixed(1)} % [${(100 * (c - h)).toFixed(0)}–${(100 * (c + h)).toFixed(0)}]`
  + ` | Zorg atteint ${(100 * boss / n).toFixed(0)} %`
  + ` | tours de héros ${(turns / n).toFixed(1)} (victoire ${wins ? (tWin / wins).toFixed(1) : '-'})`
  + ` | affamés ${(hungry / n).toFixed(2)} | monstres éliminés ${(slain / n).toFixed(1)} | KO ${(ko / n).toFixed(2)} | débordements ${(over / n).toFixed(2)} | jauge finale ${(jEnd / n).toFixed(1)}`
  + `${cut ? ` | ${cut} interrompues` : ''} | ${((Date.now() - t0) / n).toFixed(0)} ms/partie`);
if (process.env.DIST) {
  // La jauge ne fait que monter : avec MAX=99, la victoire pour une jauge M = part des parties finies sous M.
  const row = [];
  for (let M = 4; M <= 16; M++) row.push(`${M}:${(100 * jd.filter(j => j < M).length / n).toFixed(0)}%`);
  console.log('victoire selon la jauge  ' + row.join('  '));
}

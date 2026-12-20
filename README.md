# Katanas !

Jeu de plateau coopératif aux dés, 1 à 4 joueurs, dès 8 ans, environ 15 minutes, jouable dans le navigateur
sur un seul écran partagé (pensé d'abord pour une tablette en paysage). Seul, on joue deux héros.

**Jouer en ligne : https://mkowalsk.github.io/katanas/**

Des héros armés de katanas tranchent zombies et aliens, détruisent les trois antennes aliens, puis battent Zorg.

- Jeu : `index.html` + `engine.js` (le moteur, sans affichage). Seule la police vient de Google Fonts.
- La partie en cours est gardée dans le navigateur (`localStorage`) et reprend après un rechargement.
- En local : `python3 tools/serve.py`, puis http://localhost:8767/ (sans cache). Changer `engine.js?v=…` dans `index.html` quand le moteur change.

## Équilibre

`tools/sim.js` fait jouer une équipe automatique (`tools/ai.js` : meilleure suite d'actions pour les dés du tour,
relance décidée par tirages au hasard ; elle ne voit pas au-delà du tour en cours).

```
node tools/sim.js <héros 2-4> <parties> [facile|normal|heroique]
DIST=1 MAX=99 node tools/sim.js 2 100      # victoire selon la longueur de jauge, en une seule série
```

La jauge ne fait que monter : avec `MAX=99`, le taux de victoire pour une jauge M est la part des parties finies sous M.

Taux de victoire de l'équipe automatique avec les hordes (300 parties à 2 héros, 150 à 3, 100 à 4, rôles au hasard) :

| | Facile | Normal | Héroïque | Tours de héros |
|---|---|---|---|---|
| 2 héros | 96 % (jauge 12) | 89 % (10) | 77 % (8) | 30 |
| 3 héros | 99 % (11) | 90 % (9) | 69 % (7) | 31 |
| 4 héros | 96 % (11) | 89 % (8) | 72 % (6) | 39 |

Depuis le 20/12, les zombies se tranchent au total de 1 à 3 dés (≥ N), et non plus avec un seul dé. Mêmes jauges : 97 / 90 / 77 % à 2 héros, 98 / 93 / 71 % à 3, 99 / 91 / 78 % à 4.

`CALM=1` enlève les hordes, `HORDE=n` change leur seuil, `IGNORE=1` fait jouer une équipe qui ignore les hordes.

Par paire de héros (avant les hordes ; 2 héros, 600 parties, jauge 5) : de 72 % (Mila + Sacha) à 85 % (Yuki + Bruno), une fois les soins de Sacha passés à 2 cœurs.
Avant ce changement, les paires avec Sacha étaient toutes sous les autres (70 à 74 %).

## Licence

© 2026 Matthieu Kowalski, tous droits réservés. Aucune réutilisation, modification ni redistribution
sans accord écrit préalable : voir [LICENSE](LICENSE).

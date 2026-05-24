# Bataille

Un jeu de cartes Bataille (War) jouable dans le navigateur — vanilla HTML / CSS / JS, sans build.

## Jouer

Ouvre `index.html` dans un navigateur, ou sers le dossier statiquement :

```bash
python3 -m http.server 8000
# puis http://localhost:8000
```

Clique sur **BATAILLE** (ou Espace / Entrée) pour retourner les cartes.

## Règles

- Chaque joueur démarre avec 26 cartes face cachée.
- À chaque manche, les deux joueurs retournent leur carte du dessus en même temps.
- La plus haute (As > Roi > … > 2) remporte les deux cartes, ajoutées face cachée à son tas « Gagnées ».
- **Égalité** : les cartes restent en jeu et reviennent au prochain vainqueur.
- Quand la pioche d'un joueur est vide, son tas gagné est mélangé et redevient sa pioche.
- Le joueur qui n'a plus aucune carte perd la partie.

## Stack

- Aucune dépendance, aucun build.
- Animations 3D via `transform-style: preserve-3d` + Web Animations API.

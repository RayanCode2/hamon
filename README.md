# HAMON 刃紋

Site vitrine d'un katana imaginaire. Le sabre est rendu en 3D temps réel et accompagne toute la page : le défilement le dégaine, enchaîne quatre coups, le pose au sol, puis le rengaine.

![Le gros plan sur la garde](docs/garde.jpg)

| | |
|---|---|
| ![Ouverture](docs/ouverture.jpg) | ![Le hamon](docs/hamon.jpg) |
| ![Le rituel](docs/rituel.jpg) | ![Choix du numéro](docs/reservation.jpg) |

## Voir le site

Ouvrir `index.html` dans un navigateur récent (WebGL 2 requis). Il n'y a rien à installer : tout est dans ce fichier, sauf les polices, chargées depuis Google Fonts.

## Ce qu'il y a dedans

- **Aucun modèle ni texture importé** : la lame, la garde, le tressage et leurs matières sont générés par le code au chargement.
- **Brume volumétrique** poussée par une petite simulation de fluide : la lame creuse un sillage et chasse l'air en se posant.
- **Animation liée au défilement** : une seule ligne de temps pour la lame et la caméra, lissée par des ressorts.
- **Post-traitement** : flou de mouvement, profondeur de champ, reflets anamorphiques, bloom.
- **Qualité adaptative** : la résolution et les effets baissent si l'affichage ralentit.
- Mise en page mobile et prise en compte de `prefers-reduced-motion`.

## Modifier

```bash
npm install
npm run build   # régénère index.html
```

| Fichier | Rôle |
|---|---|
| `src/page.html` | textes, styles, défilement, interactions |
| `src/scene/scene.js` | sabre, lumières, chorégraphie (`KEYS`), caméra (`CAMK`) |
| `src/scene/geo.js` | géométries |
| `src/scene/tex.js` | matières procédurales |
| `src/scene/fx.js` | brume, fluide et post-traitement |
| `src/scene/lib.js` | bruits et outils |

`index.html` est généré : modifier les fichiers de `src/`, puis relancer la construction.

## À noter

La marque, les chiffres et les personnes citées sont fictifs. Le formulaire de réservation est une démonstration et n'envoie rien.

Fait avec [Three.js](https://threejs.org) (licence MIT).

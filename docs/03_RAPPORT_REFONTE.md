# ASPHALT ROYAL 2.0 — Rapport de refonte

Date : 15 décembre 2026. Branche GitHub : `refonte-asphalt-royal` (la branche `main` et le jeu en ligne ne sont pas modifiés).

## 1. Architecture du moteur

```
index.html (importmap three / addons)
└─ src/main.js → core/Game.js (boucle, états MENU / GARAGE / RACE)
   ├─ core/SceneManager.js   rendu WebGL2 PBR : HDRI (IBL), ciel panoramique, ACES, ombres PCF suivant le joueur,
   │                         EffectComposer (Render → UnrealBloom → SpeedFX → Output → FXAA), résolution dynamique,
   │                         profils LOW / MEDIUM / HIGH + AUTO (détection GPU), getStats()
   ├─ core/CameraManager.js  poursuite à ressorts (lacet + dérive, distance, hauteur), roulis, FOV vitesse + nitro,
   │                         secousses (bruit sinusoïdal), cadrage des sauts, caméra capot
   ├─ physics/PhysicsWorld.js     Rapier 0.21 : colliders trimesh statiques (route, vibreurs, tremplins, terrain), raycasts
   ├─ physics/CollisionManager.js voiture↔voiture (2 cercles, impulsion selon les masses), couloir de barrières, bonus, respawn
   ├─ vehicles/
   │   ├─ CarFactory.js / ProceduralCar.js / CarTextures.js   modèles 3D (GLB + procéduraux), matériaux PBR, LOD
   │   ├─ Vehicle.js            rig visuel : roues (rotation + braquage), suspension, feux, flammes nitro instanciées
   │   ├─ VehicleController.js  physique unique pour joueur ET IA (120 Hz) — voir §4
   │   └─ NitroSystem.js        NORMAL / PERFECT / ULTIMATE
   ├─ tracks/
   │   ├─ TrackBuilder.js   RaceTrack : spline → échantillons à pas constant, projection locale, route, vibreurs,
   │   │                    barrières, tunnels, viaducs, tremplins réels, bonus, terrain, colliders Rapier
   │   ├─ TrackDecor.js     décor instancié (tours, enseignes néon, palmiers, rochers, cactus, lampadaires, portiques, ponts)
   │   ├─ TrackTextures.js  textures canvas : asphalte multivoies (rugosité, normal map, flaques), vibreurs, béton, façades
   │   └─ TokyoNight.js / DubaiHighway.js / NevadaDesert.js
   ├─ ai/OpponentAI.js       pilote : poursuite pure + planification de vitesse par courbure, nitro, drift, dépassement
   ├─ effects/               particules GPU (2 draw calls), fumée, traces instanciées, braises nitro, étincelles, poussière
   ├─ audio/AudioManager.js  synthèse Web Audio pilotée par le régime moteur
   └─ ui/                    menu, garage, HUD (compte-tours SVG), contrôles tactiles, réglages
```

Une seule physique tourne : l'ancien `step()` Rapier dynamique a été retiré. Rapier ne sert qu'à la géométrie statique et aux raycasts.

## 2. Modèles 3D (licences vérifiées)

| Voiture | Source | Licence |
|---|---|---|
| Falcon GT | « Car Concept », Khronos glTF-Sample-Assets, modèle d'Eric Chadwick dérivé d'un modèle CC0 d'Unity Fan, © 2024 Darmstadt Graphics Group GmbH | CC-BY 4.0 (crédit obligatoire, présent dans le README) |
| Vortex R, Phantom X, Thunder RS, Royal Hyper GT | procédurales (ProceduralCar.js), créées pour le jeu | code du projet |
| Strike ZR (hypercar), Ravage GTR (GT large) | procédurales, originales, logos fictifs SK / RV | code du projet |

Chaque voiture a capot, boucliers, calandre, phares, vitrage teinté, portes, rétroviseurs, aileron, diffuseur, jantes sport, pneus sculptés (normal map), disques et étriers, échappements, peinture PBR à vernis, intérieur et logo fictif.

Autres ressources :
- HDRI : Poly Haven, CC0. Tokyo = `shanghai_bund`, Dubaï = `kloofendal_48d_partly_cloudy_puresky`, Nevada = `qwantani_dusk_2_puresky`.
- Polices : Rajdhani et Teko, SIL OFL.

## 3. Circuits reconstruits

| Circuit | Longueur | Route | Éléments |
|---|---|---|---|
| Tokyo Night | 2 435 m | 3 voies, asphalte mouillé, parapets béton + rambarde | voie express surélevée, tunnel éclairé, tours éclairées, enseignes néon fictives, lampadaires LED, 3 portiques, 3 tremplins (dont 1 tonneau) |
| Dubai Highway | 2 526 m | 4 voies, bande d'arrêt jaune, glissières | viaduc sur piles, 2 échangeurs en pont, tours de verre, gratte-ciel à flèche, palmiers, dunes, 3 portiques, 4 tremplins |
| Nevada Desert | 1 833 m | 2 voies, double ligne jaune, glissières | canyon par heightfield, viaduc au-dessus d'une gorge, tunnel dans la roche, rochers, cactus, buissons, 3 tremplins |

Collisions réelles : la route, les vibreurs, les tremplins et le terrain sont des trimesh Rapier. Les barrières sont un couloir exact (`wallHalfWidth`) bâti à la même position que leur géométrie. Il y a 12 checkpoints par circuit, répartis par paramètre t.

## 4. Physique (VehicleController)

- Pas fixe de 120 Hz.
- Suspension par raycast sur 4 roues. Le châssis a 3 degrés de liberté (pompage, tangage, roulis) et les charges des pneus viennent des ressorts.
- Modèle bicyclette avec angles de dérive et courbe de pneu, plus cercle de friction sur l'essieu arrière.
- Moteur avec courbe de couple et boîte automatique 7 rapports, avec coupure au passage.
- Mode drift : il s'amorce au frein à main et se maintient en contre-braquant, avec assistance d'angle.
- ESP sur l'angle de dérive et sur la vitesse de lacet, antipatinage.
- Les tremplins éjectent par la géométrie. Le tonneau et la vrille à plat sont scriptés et se terminent toujours. Contrôle en l'air arcade.
- Le nitro multiplie la vitesse de pointe et l'accélération, avec une poussée supplémentaire de 3,5, 5,5 ou 8,5 m/s² selon le niveau.

## 5. Tests et validation

| Test | Résultat |
|---|---|
| `node tests/run-unit-tests.mjs` | 8 / 8 |
| `tests/test-runner.html` (navigateur, mis à jour pour le nouveau moteur) | 14 / 14 : rendu, 7 voitures à 4 roues animées, raycast Rapier, contrôles, accélération / direction / freinage, nitro 3 niveaux, drift, saut réel sur tremplin de Tokyo avec réception droite, collisions, checkpoints, IA, sauvegarde, PWA, chemins relatifs |
| `node tests/physics-sim.mjs` (sans navigateur) | tout passe. Falcon GT : 0-100 en 2,15 s, 309 km/h, nitro NORMAL 336 / ULTIMATE 391 km/h, freinage 190→0 en 55 m, roulis 2,5°, drift tenu à 55°. Saut de 9 m avec réception droite, tonneau complet de 360°. |
| Surface roulable (raycast tous les 2 m, 3 positions latérales, tour complet) | 0 défaut sur les 3 circuits |
| Pilote automatique (IA HARD) sur un tour complet | Tokyo 51,8 s, Dubaï 47,2 s, Nevada 43,2 s. Aucun tête-à-queue. Les 3 IA bouclent leur tour. Un seul frottement de 0,6 s contre la glissière à la réception du tonneau de Dubaï. |
| Mise en page mobile paysage (740×360, tactile) | Aucun chevauchement après correction |
| Audio | S'exécute sans erreur. **Non écouté** : impossible ici, à valider à l'oreille. |

## 6. Performances mesurées

Machine : Intel HD Graphics 620 (portable d'entrée de gamme), canvas 1024×768. Le temps est mesuré par image (simulation + rendu + `gl.finish`), médiane et 95e centile sur 60 images en course avec 4 voitures.

| Profil | Circuit | Draw calls | Triangles | ms/image (médiane / p95) |
|---|---|---|---|---|
| LOW | Tokyo | 201 | 309 k | 10,2 / 12,9 |
| LOW | Dubaï | 199 | 370 k | 9,3 / 13,3 |
| LOW | Nevada | 184 | 346 k | 9,0 / 12,0 |
| MEDIUM | Tokyo | 295 | 479 k | 18,0 / 24,7 |
| MEDIUM | Dubaï | 293 | 570 k | 16,0 / 22,9 |
| MEDIUM | Nevada | 278 | 550 k | 13,7 / 20,2 |
| HIGH | Tokyo | 295 | 484 k | 14,4 / 20,6 |
| HIGH | Dubaï | 293 | 592 k | 13,8 / 28,2 |
| HIGH | Nevada | 278 | 581 k | 17,2 / 20,8 |

Pour comparer, la version d'origine faisait 486 draw calls à 29 FPS. Le profil AUTO choisit LOW sur cette machine. La résolution dynamique (0,6 à 1,0) protège le framerate en plein écran.

Les optimisations appliquées :
- Instanciation de tout le décor répétitif, des poteaux, des bonus, des traces et des flammes.
- Particules en 2 nuages de points.
- Textures partagées et en cache.
- Voiture LOD pour l'IA.
- Dispose des voitures, des effets et du circuit entre deux courses.
- Precache PWA limité au code (7 Mo), les modèles et ciels sont mis en cache au premier usage.

## 7. Captures

`docs/screens/` : `tokyo-drift-nitro.jpg`, `dubai-hud.jpg`, `nevada-depart.jpg`, `mobile-paysage.jpg`, `garage-7-voitures.jpg`.

## 8. Limites connues

- L'audio est synthétisé et n'a pas été écouté.
- Le flou de vitesse est un effet radial écran, pas un vrai flou de mouvement par vecteurs.
- L'occlusion ambiante (SSAO) n'est pas activée : son coût sur ce GPU est trop élevé.
- Les FPS dans le panneau de test sont plafonnés à environ 30 par le navigateur. Les mesures ci-dessus sont des temps de calcul réels.
- Les ombres de tours (Tokyo, Dubaï) sont limitées à la zone autour du joueur.

## 9. Publier sur GitHub Pages

1. Fusionner la branche `refonte-asphalt-royal` dans `main` (sur GitHub : *Pull requests → New → base main ← refonte-asphalt-royal → Merge*).
2. Ouvrir *Settings → Pages → Deploy from a branch*, choisir `main` / `(root)`.
3. Le jeu est en ligne à `https://hichamatlas75-del.github.io/COURSE-NITRO/`. Les chemins sont relatifs et le service worker passe en v2.0.0, ce qui vide l'ancien cache.

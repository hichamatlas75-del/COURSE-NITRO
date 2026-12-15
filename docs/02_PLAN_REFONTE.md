# ASPHALT ROYAL — Plan de refonte (priorisé)

## Conserver
Le flux `Game` (menu, garage, course), `SaveManager` (avec compatibilité des sauvegardes), `data/*.json`, Checkpoint/Lap/Ranking, `InputManager` + `MobileControls`, la logique 3 niveaux de `NitroSystem`, le PWA/service worker et la structure des dossiers.

## Remplacer / reconstruire

| Priorité | Composant | Décision |
|---|---|---|
| P0 | **Voitures** | Nouveau `CarFactory`. **Falcon GT** utilise un vrai modèle GLB : *Car Concept* (Khronos glTF Sample Assets, CC-BY 4.0, dérivé d'un modèle CC0 de Unity Fan). Il compte 213 k triangles avec intérieur, portières, rétroviseurs, freins, jantes et pneus texturés. Le logo Khronos est remplacé par un logo fictif ASPHALT ROYAL. Il est optimisé (WebP + meshopt) : 3,4 Mo en version haute, 2,3 Mo en LOD de 102 k triangles. Les autres voitures reçoivent un **générateur procédural premium** : carrosserie lissée par sections (loft), passages de roue, verrière, vitres, calandre, phares à projecteurs, rétroviseurs, aileron, diffuseur à ailettes, échappements, jantes à rayons, pneus à flancs, disques et étriers, intérieur. Trois architectures distinctes : hypercar, GT et muscle. |
| P0 | **Physique** | Nouveau `VehiclePhysics` à pas fixe de 120 Hz. Il comprend un modèle de pneus (dérive avant/arrière saturée), le transfert de masse, un moteur avec couple et 7 rapports automatiques, la traînée aérodynamique, un frein à main pour le drift avec stabilisation, une **suspension par roue (ressort et amortisseur) par raycast Rapier** sur la vraie géométrie (route, rampes, ponts), la rotation en l'air et la réception. **Rapier sert uniquement de monde de collision (requêtes)**, sans corps dynamique concurrent. |
| P0 | **Circuits** | Nouveau `TrackBuilder` : route multivoie texturée (couleur, rugosité, normales), bas-côtés, vibreurs, glissières à poteaux instanciés, murets en béton, marquages, panneaux, ponts avec piles, tunnels fermés éclairés, collisions Rapier. Un kit d'environnement par circuit, entièrement **instancié**. |
| P1 | **Rendu** | HDRI Poly Haven (CC0) pour l'éclairage et les reflets, ciel panoramique réel (Dubaï, Nevada), bloom contrôlé, FXAA, ombres suivant le joueur, brouillard, résolution dynamique. |
| P1 | **Caméra** | Caméra de poursuite à ressort, roulis en virage, FOV et zoom au nitro, tremblement aux impacts, recul pendant les sauts, flou radial de vitesse. |
| P1 | **Nitro / effets** | Particules GPU (un seul draw call), flammes animées par shader, traînées, onde de choc, distorsion de chaleur simulée, lignes de vitesse. Trois niveaux synchronisés avec la physique. |
| P2 | **Audio** | Moteur piloté par le régime et le rapport réels, avec harmoniques, coupure au passage de rapport, pétarades, turbo, pneus proportionnels au glissement, freinage, vent, atterrissage. |
| P2 | **Interface** | Thème noir/anthracite/rouge/orange, polices Rajdhani et Teko (OFL) embarquées, compteur circulaire avec régime et rapport, nitro à 3 niveaux, mini-carte, garage cinématique. |
| P2 | **Qualité** | Profils LOW/MEDIUM/HIGH détectés selon le GPU et l'appareil, plus une adaptation dynamique de la résolution d'après les FPS mesurés. |

## Ordre d'exécution
1. Rendu et ressources (HDRI, post-traitement, profils), car tout le reste en dépend.
2. Voitures (GLB + procédural) et garage.
3. Physique, IA et caméra.
4. Circuits (Tokyo, Dubaï, Nevada).
5. Nitro, effets et audio.
6. Interface et mobile.
7. Validation mesurée, ZIP et rapports.

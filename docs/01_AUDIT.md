# ASPHALT ROYAL — Audit technique (v1.0.0, avant refonte)

Date : 15/12/2026 · Machine de mesure : Intel HD Graphics 620 (ANGLE/D3D11), Chrome, 1024×768, DPR 1, preset MEDIUM.
Sauvegarde intégrale de la version d'origine : `_backup/asphalt-royal-v1.0.0-original.zip`.

## 1. Inventaire réel

| Élément | Constat |
|---|---|
| Fichiers source | 34 fichiers JS (~5 900 lignes), 4 CSS, aucun build. Three.js r187 et Rapier 0.21 vendorisés. |
| Modèles 3D | **Aucun fichier GLB/GLTF dans le dépôt.** `data/cars.json` pointe vers 5 `.glb` qui n'existent pas, donc c'est toujours le repli procédural qui s'affiche. |
| Textures | **Aucune texture image.** 5 textures canvas générées au runtime (asphalte 512², damier, chevrons, fenêtres d'immeubles). Pas de normal map, pas de roughness map. |
| Ciel / environnement | Couleur de fond unie. Env-map PMREM construite à partir de 3 bandes colorées. Aucune HDRI. |
| Audio | 100 % synthèse Web Audio (2 oscillateurs moteur, bruit filtré pour drift et nitro). |
| Tests | `npm test` : 8/8 OK. Ils vérifient la logique (nitro, tours, sauvegarde), pas la qualité visuelle ni la conduite. |

## 2. Voitures — insuffisantes (bloquant)
- Les 5 voitures partagent **le même profil extrudé** (`ExtrudeGeometry` de 10 points). Seuls 3 nombres changent (hauteur du nez, du toit, largeur). Ce sont en pratique des recolorations d'une même forme.
- Les ailes sont des `BoxGeometry`, le cockpit est une boîte transparente, l'aileron et le diffuseur sont des boîtes, les phares des boîtes émissives.
- Il n'y a ni portières, ni rétroviseurs, ni calandre, ni intérieur, ni vitres latérales, ni disques de frein.
- Roues : cylindres à 18 segments sans relief de pneu ni rayons de jante. La rotation et le braquage existent.
- Animations : un tangage et un roulis simples sont interpolés. Aucune vraie suspension par roue.
- Fuite mémoire : `GarageManager.displayCar` retire l'ancienne voiture sans libérer ses géométries ni ses matériaux.

## 3. Circuits — insuffisants (bloquant)
- Route : un seul ruban plat de 320 segments avec la normale forcée à (0,1,0). Une texture canvas unique est répétée. Ni bas-côtés, ni vibreurs, ni marquages multivoies.
- Barrières : deux rubans verticaux de 1,35 m, sans épaisseur, avec un matériau émissif. Pas de glissières, de poteaux ni de murets.
- Sol : un plan de 1 600 m d'une seule couleur. Aucun relief, aucune végétation.
- Tokyo : des immeubles en `BoxGeometry` (une géométrie neuve par immeuble), des « enseignes » faites de boîtes `MeshBasic` unies, des arches lumineuses. Il manque les ponts, les tunnels, la circulation et les vraies enseignes.
- Dubaï : des tours hexagonales coniques et un « tunnel » fait de demi-tores. Pas d'échangeur, de palmiers, de signalisation, de désert ni de rampes intégrées.
- Nevada : des mesas en cylindres à 7 faces et des portiques en boîtes. Pas de terrain, de canyon, de rochers, de végétation ni de tunnel rocheux.
- Rampes : des prismes triangulaires posés sur la route.
- Checkpoints : 12 secteurs répartis uniformément en `t`. C'est fonctionnel.

## 4. Moteur 3D
| Point | État |
|---|---|
| Architecture | Saine et modulaire : Game → SceneManager / CameraManager / RaceManager. Conservable. |
| Boucle de rendu | Un seul `requestAnimationFrame`, `dt` limité à 50 ms, pas de pas fixe pour la conduite (intégration à pas variable). |
| Rendu | ACES et sRGB sont corrects. **Aucun post-traitement** (pas de bloom, de flou de vitesse ni d'AA hors MSAA). |
| Lumières | Hémisphérique, directionnelle (ombres 90 m) et contre-jour. Pas d'éclairage d'environnement crédible. |
| Ombres | Seules la voiture et les rampes projettent des ombres. PCFSoft 1024/2048. |
| Matériaux | Le `MeshPhysicalMaterial` clearcoat de la carrosserie est correct, mais l'env-map est pauvre, donc il n'y a pas de vrais reflets. |
| Draw calls | **486 appels de rendu pour seulement 15 432 triangles.** Aucune instanciation : chaque immeuble, poteau ou arche est un mesh distinct, et 226 géométries sont en mémoire. |
| Particules | **Un `Mesh` et un `Material` neufs par particule.** Cela fait un appel de rendu par particule (jusqu'à 320) plus une charge GC permanente. |
| Traces de dérapage | Un mesh par trace (90). |
| Ressources | `clearWorld()` libère les géométries et les matériaux du monde. Le cache de textures n'est jamais purgé (acceptable). |
| Chargement | `tryLoadGLTF` est présent mais jamais utilisé (aucun GLB). |

**Performance mesurée : 29 FPS** en course à Tokyo (MEDIUM, 1024×768). Le volet navigateur était peut-être en arrière-plan, ce qui bride la cadence ; la mesure sera refaite au premier plan pour la comparaison finale. La cause est le nombre de draw calls, pas la géométrie.

## 5. Physique — artificielle (bloquant)
- **Rapier est initialisé mais n'a aucun effet.** Un corps dynamique est créé par voiture et sa position est réécrite à chaque frame, mais elle n'est jamais relue. On paie 4,3 Mo de WASM et un `world.step()` pour rien. Ce sont deux systèmes concurrents sans justification.
- La conduite est cinématique : `yaw += steer × turnRate`, la vitesse latérale est ramenée à 0 par interpolation, et l'accélération est une courbe ad hoc.
- Pas de modèle de pneu (angle de dérive, saturation), pas de transfert de masse, pas de rapports de boîte, pas de traînée aérodynamique réelle.
- Le drift est un bouton qui ajoute un angle visuel fixe (`steer × 0.42`). La voiture ne dérape pas physiquement.
- La hauteur est collée au spline. Les rampes sont calculées analytiquement et le saut est une vitesse verticale arbitraire. La suspension n'existe que comme rebond visuel à l'atterrissage.
- Collisions entre voitures : sphères de 2,65 m (correct pour un jeu arcade). Murs : le couloir latéral est projeté sur le spline. C'est robuste, mais limité à un tracé sans croisement.
- Le nitro modifie réellement la vitesse max (×1,18 / 1,30 / 1,44) et l'accélération. **C'est fonctionnel et sera conservé.**

## 6. IA
- Elle utilise le même contrôleur que le joueur (bon point), une visée anticipée sur le spline, un évitement simple, l'usage du nitro et du rubber-banding.
- Quand elle est bloquée, elle se téléporte. Elle ne freine qu'au-delà de 175 km/h et ne lit pas la courbure réelle pour fixer sa vitesse cible.

## 7. Audio
- Le régime est simulé par `(speedRatio × 5.2) % 1`, sans vrais rapports ni événement de passage de vitesse.
- Pas de son de freinage, d'atterrissage, de vent ni de crissement proportionnel au glissement.

## 8. Interface
- Le DOM est propre et les écrans existent (menu, garage, HUD, pause, résultats, réglages, contrôles tactiles).
- HUD : la vitesse s'affiche en chiffres uniquement, sans compte-tours, rapport engagé ni jauge circulaire.
- Les polices système (Arial Black / Impact) ne sont pas chargées localement.

## 9. Profils graphiques et mobile
- Les presets LOW/MEDIUM/HIGH existent, mais la détection se limite à « mobile → LOW, sinon MEDIUM ». Pas de détection du GPU ni d'adaptation dynamique de la résolution.
- Contrôles tactiles : inclinaison et gaz automatique, plus un mode boutons. La base est bonne.

## 10. Synthèse des défauts par gravité
1. **Critique** : voitures primitives, toutes de la même forme.
2. **Critique** : circuits vides (ruban plus boîtes), sans relief ni décor crédible.
3. **Critique** : conduite cinématique, Rapier inutile, aucune suspension.
4. **Majeur** : 486 draw calls (pas d'instanciation), particules d'un draw call chacune, 29 FPS sur iGPU.
5. **Majeur** : pas de ciel ni d'éclairage d'environnement, donc pas de reflets crédibles ; pas de post-traitement.
6. **Moyen** : effets nitro limités à des cônes et des sphères, son moteur sans boîte de vitesses.
7. **Moyen** : HUD minimal, profils qualité sans détection matérielle.
8. **Mineur** : fuite de ressources au garage, rapport de validation d'origine trop optimiste.

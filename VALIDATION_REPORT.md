# ASPHALT ROYAL — Rapport de Validation

Date : 2026-12-15  
Version : `1.0.0` (`sw.js` cache `asphalt-royal-v1.0.1`)

## 1. Résultats des tests réellement exécutés

### A. Suite automatisée Node.js (`npm test` / `node tests/run-unit-tests.mjs`)
- **Résultat** : **7 PASSED / 0 FAILED**
- Vérifications :
  1. Validité des schémas `data/cars.json` (5 véhicules) et `data/tracks.json` (3 circuits, 5 événements Carrière).
  2. Calcul des statistiques améliorées et coûts progressifs (`VehicleStats`).
  3. États Nitro (`NORMAL`, fenêtre de timing `PERFECT`, `ULTIMATE`).
  4. Progression des checkpoints, chronométrage des tours et classement (`CheckpointManager`, `LapManager`, `RankingManager`).
  5. Sauvegarde, rechargement, achat véhicule et récupération sur JSON corrompu (`SaveManager`).
  6. Initialisation et simulation physique WASM Rapier3D (`vendor/rapier/rapier.mjs`).
  7. Configuration PWA (`manifest.json`, `sw.js`, `.nojekyll`) et résolution des chemins relatifs GitHub Pages.

### B. Suite navigateur interactive (`http://localhost:8080/tests/test-runner.html`)
- **Résultat** : **14 PASSED / 0 FAILED — 0 erreur console**
- Vérifications exécutées dans un vrai navigateur WebGL :
  1. Chargement du moteur 3D (`Three.js` + `SceneManager`).
  2. Chargement des données et modèles 3D supercar (`cars.json`, `tracks.json`, géométrie procédurale détaillée).
  3. Initialisation physique Rapier3D dans le navigateur.
  4. Contrôles clavier et tactiles (`InputManager`).
  5. Accélération, freinage et direction (`VehicleController`).
  6. Nitro Normal, Perfect Nitro et Ultimate Nitro (`NitroSystem`).
  7. Drift (dérapage + remplissage Nitro).
  8. Circuits 3D, sauts sur rampes et cascades (`TrackManager` + `CollisionManager`).
  9. Collisions voiture-voiture et barrières.
  10. Checkpoints, chronomètre et classement.
  11. Adversaires IA (navigation spline + virages).
  12. Sauvegarde et rechargement `LocalStorage`.
  13. Configuration PWA (`manifest.json` + `sw.js` v1.0.1).
  14. Compatibilité chemins relatifs GitHub Pages.

### C. Vérification fonctionnelle de bout en bout (E2E navigateur sur `http://localhost:8080/`)
- **Menu Principal 3D** : Chargement sans erreur console, canvas 3D actif (`1280x712`), affichage des 6 entrées (`PLAY`, `CAREER`, `QUICK RACE`, `GARAGE`, `COLLECTION`, `SETTINGS`), `START RACING`, profil (`LVL 1`, `$5,000`).
- **Garage 3D Interactif** : Ouverture de `Falcon GT`, sélection de teinte métallisée (`Tokyo Cyan`), inspection d'un véhicule verrouillé (`Vortex R` à `$4,500`) avec désactivation cohérente des boutons d'amélioration tant que non débloqué, retour menu fonctionnel.
- **Configuration & Course Active** : Affichage des 3 circuits (`TOKYO NIGHT`, `DUBAI HIGHWAY`, `NEVADA DESERT`), des 4 modes Quick Race (`QUICK RACE`, `TIME ATTACK`, `ELIMINATION`, `STUNT RACE`) et 3 difficultés IA (`EASY`, `NORMAL`, `HARD`). Lancement de course, décompte `3-2-1-GO!`, accélération (`W` jusqu'à `124 KM/H` mesuré), déclenchement Nitro (`Space` avec affichage `NITRO ACTIVE` + `TAP AGAIN: PERFECT!`), bouton Pause HUD (`❚❚`) figeant le chronomètre et affichant `RACE PAUSED`.

## 2. Performances constatées et notes techniques

- **Environnement de test** : Rendu WebGL logiciel headless (SwiftShader) dans la VM distante — la boucle de rendu fonctionne sans erreur ni fuite, avec une cadence ralentie par l'absence de GPU matériel dans le conteneur headless ; sur PC/mobile dotés d'accélération WebGL matérielle, les presets `LOW` (pixel ratio ≤ 1.0, ombres désactivées, 60 particules max), `MEDIUM` et `HIGH` adaptent la charge GPU.
- **Modèles 3D** : Aucun fichier `.glb` propriétaire n'étant fourni, les 5 supercars utilisent des modèles 3D procéduraux sculptés (`ExtrudeGeometry` aérodynamique, peinture métallisée `MeshPhysicalMaterial` clearcoat, ailes, ailerons GT, phares/feux LED, roues tournantes, flammes nitro). `AssetManager.tryLoadGLTF()` reste prêt pour charger d'éventuels modèles `.glb` déposés dans `assets/models/cars/`.
- **Audio** : Synthèse 100 % Web Audio API (`AudioManager.js`), sans fichiers MP3 externes susceptibles de générer des 404 ou d'alourdir le cache PWA.

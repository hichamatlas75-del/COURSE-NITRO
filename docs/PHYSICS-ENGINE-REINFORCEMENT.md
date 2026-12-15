# ASPHALT ROYAL — Renforcement de la physique automobile

Version de travail : 15 décembre 2026

## Modifications

### 1. Pneumatiques et adhérence combinée

`src/vehicles/VehicleController.js`

- Ajout d'une capacité de grip sensible à la charge verticale : une hausse de charge n'entraîne plus une hausse strictement linéaire de l'adhérence.
- Application d'un cercle de friction par essieu : accélération, freinage et force latérale consomment le même budget d'adhérence.
- Répartition du freinage de service avec biais avant et frein à main agissant principalement sur l'essieu arrière.
- Ajout des états de diagnostic `absActive` et `tractionControlActive`.
- Calcul de l'inertie de lacet à partir de la masse, de l'empattement et de la voie, plutôt qu'une approximation basée sur le produit des distances d'essieux.
- Conservation du pas de simulation interne de 120 Hz, des rapports automatiques, du nitro et des assistances arcade.

### 2. Collisions véhicule-véhicule

`src/physics/CollisionManager.js`

- Remplacement des cercles de collision simplifiés par un test SAT 2D entre rectangles orientés (OBB).
- Correction de pénétration pondérée par les masses.
- Impulsion normale avec restitution modérée.
- Réaction de lacet selon le point de contact et l'inertie approximative de chaque véhicule.
- Impulsion tangentielle limitée pour simuler le frottement lors des contacts latéraux.

### 3. Tests

`tests/run-unit-tests.mjs`

- Tests du modèle de grip sensible à la charge.
- Tests de la limite combinée longitudinale/latérale.
- Test de l'inertie de lacet.
- Test d'intégration de la conduite : accélération et changement de cap sur sol de test.

## Résultats exécutés

- `npm test` : 11 réussis, 0 échec.
- `node --check` : VehicleController.js, CollisionManager.js, Vehicle.js et run-unit-tests.mjs sans erreur de syntaxe.

## Limites explicites

- La dynamique automobile reste un modèle arcade personnalisé avec suspension par raycasts et modèle bicyclette par essieu ; ce n'est pas une simulation automobile professionnelle complète.
- Rapier est utilisé ici pour les colliders statiques et les raycasts de suspension. Les véhicules ne sont pas des corps rigides Rapier dynamiques.
- Les collisions OBB entre voitures sont résolues dans le plan X/Z ; les collisions de piste et la suspension restent traitées par les systèmes existants.
- Aucun test visuel navigateur, benchmark FPS sur téléphone ou validation de conduite avec manette physique n'a été exécuté dans cet environnement.

# ASPHALT ROYAL — Vehicle Visual Feedback 1.4.0

## Delivered

- Damped chassis bounce driven by average suspension compression.
- Subtle body pitch under braking/acceleration and body roll while steering at speed.
- Collision reaction impulse with damped pitch/roll and a short chassis bounce.
- Vehicle-to-vehicle contacts and track-wall impacts now trigger the visual reaction on the affected car.
- Existing per-wheel suspension travel, steering pivots, angular wheel spin, brake lights and nitro flames are preserved.

## Technical boundaries

The visual response is layered on top of the existing physics state. It does not alter collision impulses, vehicle mass, tyre forces, or race outcomes. The effect is intentionally damped to avoid exaggerated body deformation and unstable visuals.

## Validation

- `node --check src/vehicles/Vehicle.js` — PASS
- `node --check src/racing/RaceManager.js` — PASS
- `npm test` — 12 PASS / 0 FAIL

A real browser session, mobile-device performance check, and visual inspection remain to be performed by the project owner.

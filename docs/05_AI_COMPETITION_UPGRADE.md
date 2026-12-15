# ASPHALT ROYAL — Competitive AI upgrade (v2.0.4 / package 1.3.0)

## Delivered

- Five deterministic driver personalities: Attacker, Technical, Tactician, Sprinter and Defender.
- Each race opponent receives a distinct personality by grid index.
- Predictive corner-speed planning scans track curvature and calculates braking distance.
- Pure-pursuit steering with speed-sensitive steering lock and yaw-rate damping.
- Traffic awareness detects vehicles ahead, selects a passing lane and applies controlled braking when closing too quickly.
- Nitro is selected strategically for stable straights, sufficient charge and cooldown availability.
- Drift decisions depend on corner curvature, speed and driver risk profile.
- Recovery detects wrong-way driving, low-speed stalls and lack of progress; recovery is cooldown-limited.
- Opponents continue to use the same VehicleController as the player; no scripted spline movement was added.

## Validation

`npm test`: 12 passed, 0 failed. The added AI test verifies personality assignment and bounded throttle, brake and steering outputs.

## Limitations

The automated test is a unit-level simulation with a synthetic track. It does not establish that overtaking, race balance, or recovery are visually correct in a live browser session. Those require real gameplay testing on each track and graphics preset.

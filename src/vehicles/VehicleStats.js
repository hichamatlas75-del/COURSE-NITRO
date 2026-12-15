/**
 * ASPHALT ROYAL — Vehicle Stats Calculator
 * Computes effective vehicle performance from base stats + Garage upgrades (engine, nitro, handling).
 */

export function computeEffectiveStats(carConfig, customization = {}) {
  const base = carConfig.stats;
  const engineLvl = Math.max(1, customization.engineLevel || 1);
  const nitroLvl = Math.max(1, customization.nitroLevel || 1);
  const handlingLvl = Math.max(1, customization.handlingLevel || 1);

  const engineBonus = engineLvl - 1;
  const nitroBonus = nitroLvl - 1;
  const handlingBonus = handlingLvl - 1;

  const topSpeedKmh = Math.round(base.topSpeed + engineBonus * 14);
  const acceleration = Math.min(100, Math.round(base.acceleration + engineBonus * 3.5));
  const handling = Math.min(100, Math.round(base.handling + handlingBonus * 3.5));
  const nitro = Math.min(100, Math.round(base.nitro + nitroBonus * 4));
  const braking = Math.min(100, Math.round(base.braking + handlingBonus * 2.5));
  const mass = base.mass;

  // Derived simulation units (m/s & rates)
  const maxSpeedMs = topSpeedKmh / 3.6;
  const accelForce = 24 + (acceleration / 100) * 26; // m/s^2 arcade punch
  const brakeForce = 32 + (braking / 100) * 28;
  const turnRate = 1.65 + (handling / 100) * 1.15;
  const nitroPower = 1.18 + (nitro / 100) * 0.24;
  const nitroCapacity = 100 + nitroBonus * 12;

  return {
    topSpeedKmh,
    acceleration,
    handling,
    nitro,
    braking,
    mass,
    engineLevel: engineLvl,
    nitroLevel: nitroLvl,
    handlingLevel: handlingLvl,
    maxSpeedMs,
    accelForce,
    brakeForce,
    turnRate,
    nitroPower,
    nitroCapacity
  };
}

export function getUpgradeCost(carConfig, statKey, currentLevel) {
  const baseMap = {
    engine: carConfig.upgrades?.engineCostBase || 1500,
    nitro: carConfig.upgrades?.nitroCostBase || 1200,
    handling: carConfig.upgrades?.handlingCostBase || 1300
  };
  const base = baseMap[statKey] || 1500;
  return Math.round(base * Math.pow(1.55, Math.max(0, currentLevel - 1)));
}

/**
 * ASPHALT ROYAL — Global Configuration & GitHub Pages Path Resolver
 */

export const APP_VERSION = '1.0.0';
export const SAVE_STORAGE_KEY = 'asphalt_royal_save_v1';

export const GAME_MODES = {
  QUICK_RACE: {
    id: 'QUICK_RACE',
    label: 'QUICK RACE',
    description: 'Immediate 4-car arcade showdown',
    opponents: 3,
    defaultLaps: 3
  },
  CAREER: {
    id: 'CAREER',
    label: 'CAREER',
    description: 'Championship progression & rewards',
    opponents: 3,
    defaultLaps: 2
  },
  TIME_ATTACK: {
    id: 'TIME_ATTACK',
    label: 'TIME ATTACK',
    description: 'Solo run to shatter your personal record',
    opponents: 0,
    defaultLaps: 2
  },
  ELIMINATION: {
    id: 'ELIMINATION',
    label: 'ELIMINATION',
    description: 'Last place eliminated every 25 seconds',
    opponents: 3,
    defaultLaps: 5,
    eliminationInterval: 25
  },
  STUNT_RACE: {
    id: 'STUNT_RACE',
    label: 'STUNT RACE',
    description: 'Earn massive bonus points from jumps, drifts & rolls',
    opponents: 3,
    defaultLaps: 2
  }
};

export const AI_DIFFICULTIES = {
  EASY: {
    id: 'EASY',
    label: 'EASY',
    speedMultiplier: 0.78,
    nitroUsageChance: 0.25,
    cornerSkill: 0.75,
    rubberBandStrength: 0.10
  },
  NORMAL: {
    id: 'NORMAL',
    label: 'NORMAL',
    speedMultiplier: 0.92,
    nitroUsageChance: 0.55,
    cornerSkill: 0.88,
    rubberBandStrength: 0.16
  },
  HARD: {
    id: 'HARD',
    label: 'HARD',
    speedMultiplier: 1.03,
    nitroUsageChance: 0.82,
    cornerSkill: 0.96,
    rubberBandStrength: 0.22
  }
};

export const GRAPHICS_PRESETS = {
  LOW: {
    id: 'LOW',
    label: 'LOW',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    maxParticles: 60,
    antialias: false,
    envReflections: false,
    drawDistance: 420
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'MEDIUM',
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    maxParticles: 160,
    antialias: true,
    envReflections: true,
    drawDistance: 650
  },
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    maxParticles: 320,
    antialias: true,
    envReflections: true,
    drawDistance: 900
  }
};

export const PHYSICS_CONFIG = {
  gravity: -28.0, // Arcade snappy gravity for dramatic jumps
  fixedTimeStep: 1 / 60,
  maxSubSteps: 4,
  roadWidth: 26,
  wallHeight: 3.2
};

/**
 * Detects touch / mobile device safely without assuming window exists (for Node tests)
 */
export function isMobileDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );
}

/**
 * Resolves any relative path cleanly on root domains, GitHub Pages subpaths,
 * and nested pages (like tests/test-runner.html) by resolving against app root via import.meta.url.
 */
export function resolvePath(relativePath) {
  const clean = String(relativePath || '').replace(/^\/+/, '');
  try {
    if (typeof import.meta !== 'undefined' && import.meta.url && import.meta.url.startsWith('http')) {
      return new URL(`../${clean}`, import.meta.url).href;
    }
  } catch {
    // fallback for Node unit tests
  }
  return `./${clean}`;
}

export function getDefaultQuality() {
  return isMobileDevice() ? 'LOW' : 'MEDIUM';
}

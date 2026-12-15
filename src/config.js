/**
 * ASPHALT ROYAL — Global Configuration & GitHub Pages Path Resolver
 */

export const APP_VERSION = '2.0.1';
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
    renderScale: 0.85,
    minRenderScale: 0.6,
    shadows: false,
    shadowMapSize: 512,
    maxParticles: 400,
    antialias: false,
    fxaa: true,
    bloom: false,
    speedBlur: false,
    envReflections: true,
    drawDistance: 900,
    decorDensity: 0.45,
    carDetail: 'lod',
    skyRes: '2k'
  },
  MEDIUM: {
    id: 'MEDIUM',
    label: 'MEDIUM',
    maxPixelRatio: 1.25,
    renderScale: 1.0,
    minRenderScale: 0.65,
    shadows: true,
    shadowMapSize: 1024,
    maxParticles: 900,
    antialias: false,
    fxaa: true,
    bloom: true,
    speedBlur: true,
    envReflections: true,
    drawDistance: 1300,
    decorDensity: 0.75,
    carDetail: 'lod',
    skyRes: '4k'
  },
  HIGH: {
    id: 'HIGH',
    label: 'HIGH',
    maxPixelRatio: 2.0,
    renderScale: 1.0,
    minRenderScale: 0.7,
    shadows: true,
    shadowMapSize: 2048,
    maxParticles: 1800,
    antialias: false,
    fxaa: true,
    bloom: true,
    speedBlur: true,
    envReflections: true,
    drawDistance: 1800,
    decorDensity: 1.0,
    carDetail: 'hi',
    skyRes: '4k'
  }
};

export const PHYSICS_CONFIG = {
  gravity: -22.0, // Slightly heavier than Earth for punchy arcade jumps
  fixedTimeStep: 1 / 120,
  maxSubSteps: 8,
  roadWidth: 26,
  wallHeight: 1.2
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
  return 'AUTO';
}

/**
 * Picks LOW / MEDIUM / HIGH from the real GPU (WEBGL_debug_renderer_info), device type and core count.
 * shortcut: string heuristics, refined at runtime by SceneManager's dynamic resolution.
 */
export function detectQuality(renderer) {
  let gpu = '';
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch {
    gpu = '';
  }
  const g = gpu.toLowerCase();
  const mobile = isMobileDevice();
  const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  let quality = 'MEDIUM';
  if (/swiftshader|llvmpipe|software|mali-4|mali-t|adreno \(tm\) [2-5]\d\d|powervr/.test(g)) quality = 'LOW';
  else if (mobile) quality = /apple gpu|adreno \(tm\) (7|8)\d\d|mali-g7|mali-g9|immortalis|xclipse/.test(g) ? 'MEDIUM' : 'LOW';
  else if (/nvidia|geforce|rtx|gtx|radeon (rx|pro)|apple m\d|apple gpu|arc\(tm\)|intel\(r\) arc/.test(g)) quality = 'HIGH';
  else if (/intel/.test(g)) quality = /iris|xe/.test(g) ? 'MEDIUM' : 'LOW';
  if (cores <= 2) quality = 'LOW';
  return { quality, gpu };
}

/**
 * ASPHALT ROYAL — Track Manager
 * Loads one of the three rebuilt circuits (RaceTrack, see TrackBuilder.js) into the world group and registers
 * its drivable surfaces in the Rapier collision world.
 */

import { buildTokyoNight } from './TokyoNight.js';
import { buildDubaiHighway } from './DubaiHighway.js';
import { buildNevadaDesert } from './NevadaDesert.js';
import { setTextureAnisotropy } from './TrackTextures.js';

export class TrackManager {
  constructor(assetManager) {
    this.assetManager = assetManager;
    this.currentTrack = null;
  }

  loadTrack(trackId, sceneManager, physicsWorld = null) {
    sceneManager.clearWorld();
    const maxAniso = sceneManager.renderer.capabilities.getMaxAnisotropy();
    setTextureAnisotropy(Math.min(maxAniso, sceneManager.quality === 'LOW' ? 4 : 8));

    const t0 = performance.now();
    if (trackId === 'dubai-highway') {
      this.currentTrack = buildDubaiHighway(this.assetManager, sceneManager, physicsWorld);
    } else if (trackId === 'nevada-desert') {
      this.currentTrack = buildNevadaDesert(this.assetManager, sceneManager, physicsWorld);
    } else {
      this.currentTrack = buildTokyoNight(this.assetManager, sceneManager, physicsWorld);
    }
    this.currentTrack.buildMs = Math.round(performance.now() - t0);

    sceneManager.worldGroup.add(this.currentTrack.group);
    return this.currentTrack;
  }

  update(dt) {
    if (this.currentTrack) this.currentTrack.update(dt);
  }
}

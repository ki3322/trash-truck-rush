/**
 * Shared constants: screen size and the garbage truck's shape (pixels at
 * pxPerMeter; the 3D models and the run physics both derive from these).
 * Gameplay tuning for the first-person run lives in runConfig.ts.
 */
export const GAME_CONFIG = {
  version: 2,
  width: 720,
  height: 1280,
  pxPerMeter: 50,

  truckHalfWidth: 65,
  openingHalfWidth: 46,
  truck: {
    lipWidth: 10,
    lipHeight: 44,
    rimHeight: 150,
    boxWidth: 170,
    boxHeight: 210,
    cabWidth: 80,
    cabHeight: 165,
    chassisClearance: 34,
    wheelRadius: 26,
  },
} as const;

export type GameConfig = typeof GAME_CONFIG;

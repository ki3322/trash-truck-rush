import { GAME_CONFIG } from '../config/gameConfig';

const PX = 1 / GAME_CONFIG.pxPerMeter;
const T = GAME_CONFIG.truck;

/** Truck measurements in metres, along the truck from its rear (x) and across it (z). */
export interface TruckDims {
  readonly openStart: number;
  readonly openEnd: number;
  readonly boxEnd: number;
  readonly length: number;
  readonly rimY: number;
  readonly boxY: number;
  readonly halfWidth: number;
  readonly openHalfWidth: number;
}

export function truckDims(openingWidthPx: number): TruckDims {
  const lip = T.lipWidth * PX;
  const openEnd = lip + openingWidthPx * PX;
  const boxEnd = openEnd + lip + T.boxWidth * PX;
  return {
    openStart: lip,
    openEnd,
    boxEnd,
    length: boxEnd + T.cabWidth * PX,
    rimY: T.rimHeight * PX,
    boxY: T.boxHeight * PX,
    halfWidth: GAME_CONFIG.truckHalfWidth * PX,
    openHalfWidth: GAME_CONFIG.openingHalfWidth * PX,
  };
}

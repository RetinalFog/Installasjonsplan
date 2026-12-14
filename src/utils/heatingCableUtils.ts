import { FloorPlan, HeatingCableData, PlacedSymbol } from '../types/project';
import { findSymbolDefinition } from '../data/symbols';
import { computeRoomAreaPx2, findRoomForSymbol } from './geometryUtils';

export interface HeatingCableCalculation {
  roomName: string | null;
  roomAreaM2: number | null;
  isInheritingRoomArea: boolean;
  grossAreaM2: number;
  obstacleAreaM2: number;
  heatedAreaM2: number;
  cableLengthM: number;
  totalWatt: number;
  /** Center-to-center (c/c) avstand i cm: (nettoAreal / kabellengde) * 100 */
  ccCm: number | null;
  /** Flateeffekt i W/m²: totalWatt / nettoAreal */
  wattPerM2: number | null;
  /** Lineær effekt i W/m: totalWatt / kabellengde */
  wattPerM: number | null;
  /** Teoretisk kabelresistans ved 230 V (Ω) = 230² / P */
  nominalResistanceOhm: number | null;
  /** Godkjent toleranseintervall (-5% / +10%) for kontrollmåling */
  resistanceRangeOhm: { min: number; max: number } | null;
}

export function computeHeatingCableMetrics(
  symbol: PlacedSymbol,
  floor: FloorPlan,
  pixelsPerMeter: number
): HeatingCableCalculation {
  const hc: HeatingCableData = symbol.metadata.heatingCable || {};
  const ppm = Math.max(5, pixelsPerMeter || 80);

  const def = findSymbolDefinition(symbol.symbolTypeId, []);
  const containingRoom = findRoomForSymbol(floor.rooms || [], symbol, def);
  const roomAreaM2 = containingRoom
    ? Number((computeRoomAreaPx2(containingRoom) / (ppm * ppm)).toFixed(2))
    : null;

  // Inherit from room by default unless explicitly overridden (useRoomArea === false)
  const wantsRoomArea = hc.useRoomArea !== false;
  const isInheritingRoomArea = wantsRoomArea && roomAreaM2 !== null;

  const grossAreaM2 = isInheritingRoomArea
    ? roomAreaM2!
    : Math.max(0, Number(hc.grossAreaM2 ?? roomAreaM2 ?? 0));

  const obstacleAreaM2 = Math.max(0, Number(hc.obstacleAreaM2 ?? 0));
  const heatedAreaM2 = Math.max(0, Number((grossAreaM2 - obstacleAreaM2).toFixed(2)));

  const cableLengthM = Math.max(0, Number(hc.cableLengthM ?? 0));
  const totalWatt = Math.max(0, Number(hc.totalWatt ?? 0));

  const ccCm =
    heatedAreaM2 > 0 && cableLengthM > 0
      ? Number(((heatedAreaM2 / cableLengthM) * 100).toFixed(1))
      : null;

  const wattPerM2 =
    heatedAreaM2 > 0 && totalWatt > 0
      ? Number((totalWatt / heatedAreaM2).toFixed(1))
      : null;

  const wattPerM =
    cableLengthM > 0 && totalWatt > 0
      ? Number((totalWatt / cableLengthM).toFixed(1))
      : null;

  const nominalResistanceOhm =
    totalWatt > 0 ? Number(((230 * 230) / totalWatt).toFixed(1)) : null;

  const resistanceRangeOhm = nominalResistanceOhm
    ? {
        min: Number((nominalResistanceOhm * 0.95).toFixed(1)),
        max: Number((nominalResistanceOhm * 1.1).toFixed(1)),
      }
    : null;

  return {
    roomName: containingRoom?.name || null,
    roomAreaM2,
    isInheritingRoomArea,
    grossAreaM2,
    obstacleAreaM2,
    heatedAreaM2,
    cableLengthM,
    totalWatt,
    ccCm,
    wattPerM2,
    wattPerM,
    nominalResistanceOhm,
    resistanceRangeOhm,
  };
}

export function formatNoDecimal(val: number, decimals = 1): string {
  return val.toFixed(decimals).replace('.', ',');
}

import {
  CustomSymbol,
  FloorDiffSummary,
  FloorPlan,
  PlacedSymbol,
  Revision,
  RevisionCloud,
  RevisionDiffResult,
  SymbolDiffItem,
  SymbolTypeSummary,
} from '../types/project';
import { findSymbolDefinition } from '../data/symbols';

function describeMetadataChanges(
  base: PlacedSymbol,
  target: PlacedSymbol,
  pixelsPerMeter: number,
  customSymbols: CustomSymbol[]
): string[] {
  const changes: string[] = [];

  if (base.symbolTypeId !== target.symbolTypeId) {
    const oldDef = findSymbolDefinition(base.symbolTypeId, customSymbols);
    const newDef = findSymbolDefinition(target.symbolTypeId, customSymbols);
    const oldName = oldDef?.name || base.symbolTypeId;
    const newName = newDef?.name || target.symbolTypeId;
    changes.push(`Byttet symbol: ${oldName} → ${newName}`);
  }

  const dist = Math.hypot(target.x - base.x, target.y - base.y);
  if (dist > 4) {
    const meters = dist / Math.max(1, pixelsPerMeter || 80);
    const formatted = meters.toFixed(2).replace('.', ',');
    changes.push(`Flyttet (${formatted} m)`);
  }

  if (Math.round(base.rotation) !== Math.round(target.rotation)) {
    changes.push(`Rotasjon: ${Math.round(base.rotation)}° → ${Math.round(target.rotation)}°`);
  }

  const bMeta = base.metadata;
  const tMeta = target.metadata;

  if ((bMeta.circuit || '') !== (tMeta.circuit || '')) {
    changes.push(`Kurs: ${bMeta.circuit || '–'} → ${tMeta.circuit || '–'}`);
  }
  if ((bMeta.elNumber || '') !== (tMeta.elNumber || '')) {
    changes.push(`El-nr: ${bMeta.elNumber || '–'} → ${tMeta.elNumber || '–'}`);
  }
  if ((bMeta.room || '') !== (tMeta.room || '')) {
    changes.push(`Rom: ${bMeta.room || '–'} → ${tMeta.room || '–'}`);
  }
  if (bMeta.heightCm !== tMeta.heightCm) {
    changes.push(`Høyde: ${bMeta.heightCm ?? '–'} cm → ${tMeta.heightCm ?? '–'} cm`);
  }
  if ((bMeta.changeTag || '') !== (tMeta.changeTag || '')) {
    changes.push(`Tillegg: ${tMeta.changeTag || 'Fjernet'}`);
  }
  if (
    (bMeta.customLetter || '') !== (tMeta.customLetter || '') ||
    (bMeta.customLabel || '') !== (tMeta.customLabel || '')
  ) {
    changes.push(
      `Merking: [${bMeta.customLetter || '?'}] ${bMeta.customLabel || ''} → [${
        tMeta.customLetter || '?'
      }] ${tMeta.customLabel || ''}`.trim()
    );
  }
  if (
    JSON.stringify(bMeta.heatingCable || null) !==
    JSON.stringify(tMeta.heatingCable || null)
  ) {
    changes.push('Varmekabel-beregning oppdatert');
  }
  if ((bMeta.notes || '') !== (tMeta.notes || '')) {
    changes.push('Notat oppdatert');
  }

  return changes;
}

/**
 * Sammenligner alle etasjer mellom to revisjoner og returnerer samlet endringslogg,
 * summering per symboltype og gruppering per etasje.
 */
export function computeRevisionDiff(
  baseRevision: Revision,
  targetRevision: Revision,
  customSymbols: CustomSymbol[]
): RevisionDiffResult {
  const items: SymbolDiffItem[] = [];
  const summaryMap = new Map<string, SymbolTypeSummary>();
  const floorSummaries: FloorDiffSummary[] = [];

  const ensureSummary = (symbolTypeId: string): SymbolTypeSummary => {
    let entry = summaryMap.get(symbolTypeId);
    if (!entry) {
      const def = findSymbolDefinition(symbolTypeId, customSymbols);
      entry = {
        symbolTypeId,
        symbolName: def?.name || symbolTypeId,
        added: 0,
        removed: 0,
        modified: 0,
        netDelta: 0,
      };
      summaryMap.set(symbolTypeId, entry);
    }
    return entry;
  };

  // Collect union of all floors ordered by levelIndex
  const baseFloorMap = new Map<string, FloorPlan>(
    baseRevision.floors.map((f) => [f.id, f])
  );
  const targetFloorMap = new Map<string, FloorPlan>(
    targetRevision.floors.map((f) => [f.id, f])
  );

  const orderedFloorIds: string[] = [];
  const seen = new Set<string>();
  const allFloors = [...targetRevision.floors, ...baseRevision.floors].sort(
    (a, b) => a.levelIndex - b.levelIndex
  );
  for (const f of allFloors) {
    if (!seen.has(f.id)) {
      seen.add(f.id);
      orderedFloorIds.push(f.id);
    }
  }

  for (const floorId of orderedFloorIds) {
    const baseFloor = baseFloorMap.get(floorId);
    const targetFloor = targetFloorMap.get(floorId);
    const floorName = targetFloor?.name || baseFloor?.name || 'Etasje';

    const baseSymbols = baseFloor?.symbols || [];
    const targetSymbols = targetFloor?.symbols || [];
    const floorPixelsPerMeter =
      targetFloor?.background?.pixelsPerMeter ||
      baseFloor?.background?.pixelsPerMeter ||
      80;

    const baseMap = new Map<string, PlacedSymbol>(baseSymbols.map((s) => [s.id, s]));
    const targetMap = new Map<string, PlacedSymbol>(targetSymbols.map((s) => [s.id, s]));

    const floorItems: SymbolDiffItem[] = [];
    let floorAdded = 0;
    let floorRemoved = 0;
    let floorModified = 0;

    for (const target of targetSymbols) {
      const base = baseMap.get(target.id);
      const def = findSymbolDefinition(target.symbolTypeId, customSymbols);
      const symbolName = def?.name || target.symbolTypeId;

      if (!base) {
        const summary = ensureSummary(target.symbolTypeId);
        summary.added += 1;
        summary.netDelta += 1;
        floorAdded += 1;
        const item: SymbolDiffItem = {
          id: target.id,
          floorId,
          floorName,
          kind: 'added',
          symbolTypeId: target.symbolTypeId,
          symbolName,
          targetSymbol: target,
          changes: [
            'Lagt til',
            ...(target.metadata.changeTag ? [`Tillegg: ${target.metadata.changeTag}`] : []),
            ...(target.metadata.room ? [`Rom: ${target.metadata.room}`] : []),
            ...(target.metadata.circuit ? [`Kurs: ${target.metadata.circuit}`] : []),
          ],
          x: target.x,
          y: target.y,
        };
        items.push(item);
        floorItems.push(item);
      } else {
        const changes = describeMetadataChanges(
          base,
          target,
          floorPixelsPerMeter,
          customSymbols
        );
        if (changes.length > 0) {
          const dist = Math.hypot(target.x - base.x, target.y - base.y);
          const kind = dist > 4 && changes.length === 1 ? 'moved' : 'modified';
          if (base.symbolTypeId !== target.symbolTypeId) {
            // Reflect material/billing delta in summary: -1 old symbol type, +1 new symbol type
            const oldSummary = ensureSummary(base.symbolTypeId);
            oldSummary.removed += 1;
            oldSummary.netDelta -= 1;
            const newSummary = ensureSummary(target.symbolTypeId);
            newSummary.added += 1;
            newSummary.netDelta += 1;
            newSummary.modified += 1;
          } else {
            const summary = ensureSummary(target.symbolTypeId);
            summary.modified += 1;
          }
          floorModified += 1;
          const item: SymbolDiffItem = {
            id: target.id,
            floorId,
            floorName,
            kind,
            symbolTypeId: target.symbolTypeId,
            symbolName,
            baseSymbol: base,
            targetSymbol: target,
            changes,
            x: target.x,
            y: target.y,
          };
          items.push(item);
          floorItems.push(item);
        }
      }
    }

    for (const base of baseSymbols) {
      if (!targetMap.has(base.id)) {
        const def = findSymbolDefinition(base.symbolTypeId, customSymbols);
        const symbolName = def?.name || base.symbolTypeId;
        const summary = ensureSummary(base.symbolTypeId);
        summary.removed += 1;
        summary.netDelta -= 1;
        floorRemoved += 1;
        const item: SymbolDiffItem = {
          id: base.id,
          floorId,
          floorName,
          kind: 'removed',
          symbolTypeId: base.symbolTypeId,
          symbolName,
          baseSymbol: base,
          changes: [
            'Fjernet',
            ...(base.metadata.room ? [`Rom: ${base.metadata.room}`] : []),
            ...(base.metadata.circuit ? [`Kurs: ${base.metadata.circuit}`] : []),
          ],
          x: base.x,
          y: base.y,
        };
        items.push(item);
        floorItems.push(item);
      }
    }

    floorSummaries.push({
      floorId,
      floorName,
      added: floorAdded,
      removed: floorRemoved,
      modified: floorModified,
      items: floorItems,
    });
  }

  const summaries = Array.from(summaryMap.values()).sort((a, b) => {
    const scoreA = Math.abs(a.netDelta) * 10 + a.added + a.removed + a.modified;
    const scoreB = Math.abs(b.netDelta) * 10 + b.added + b.removed + b.modified;
    return scoreB - scoreA;
  });

  return {
    baseRevision,
    targetRevision,
    items,
    summaries,
    floorSummaries,
  };
}

function clusterItemsToClouds(
  floorItems: SymbolDiffItem[],
  options?: { clusterDistancePx?: number; startIndex?: number }
): Omit<RevisionCloud, 'id'>[] {
  if (floorItems.length === 0) return [];

  const clusterDist = options?.clusterDistancePx ?? 145;
  const visited = new Set<number>();
  const clusters: SymbolDiffItem[][] = [];

  for (let i = 0; i < floorItems.length; i++) {
    if (visited.has(i)) continue;
    const queue = [i];
    visited.add(i);
    const group: SymbolDiffItem[] = [];

    while (queue.length > 0) {
      const idx = queue.shift()!;
      const cur = floorItems[idx];
      group.push(cur);

      for (let j = 0; j < floorItems.length; j++) {
        if (visited.has(j)) continue;
        const other = floorItems[j];
        if (Math.hypot(cur.x - other.x, cur.y - other.y) <= clusterDist) {
          visited.add(j);
          queue.push(j);
        }
      }
    }
    clusters.push(group);
  }

  clusters.sort((a, b) => {
    const ay = a.reduce((s, x) => s + x.y, 0) / a.length;
    const by = b.reduce((s, x) => s + x.y, 0) / b.length;
    if (Math.abs(ay - by) > 70) return ay - by;
    const ax = a.reduce((s, x) => s + x.x, 0) / a.length;
    const bx = b.reduce((s, x) => s + x.x, 0) / b.length;
    return ax - bx;
  });

  const startIdx = options?.startIndex ?? 1;
  const pad = 42;

  return clusters.map((group, idx) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const item of group) {
      minX = Math.min(minX, item.x);
      minY = Math.min(minY, item.y);
      maxX = Math.max(maxX, item.x);
      maxY = Math.max(maxY, item.y);
      if (item.baseSymbol && item.targetSymbol) {
        minX = Math.min(minX, item.baseSymbol.x);
        minY = Math.min(minY, item.baseSymbol.y);
        maxX = Math.max(maxX, item.baseSymbol.x);
        maxY = Math.max(maxY, item.baseSymbol.y);
      }
    }

    const rawW = maxX - minX + pad * 2;
    const rawH = maxY - minY + pad * 2;
    const width = Math.max(100, Math.round(rawW));
    const height = Math.max(76, Math.round(rawH));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const added = group.filter((g) => g.kind === 'added').length;
    const removed = group.filter((g) => g.kind === 'removed').length;
    const swapped = group.filter(
      (g) =>
        g.kind === 'modified' &&
        g.baseSymbol &&
        g.targetSymbol &&
        g.baseSymbol.symbolTypeId !== g.targetSymbol.symbolTypeId
    ).length;
    const modified = group.length - added - removed - swapped;

    const noteParts: string[] = [];
    if (added > 0) noteParts.push(`+${added} ny`);
    if (removed > 0) noteParts.push(`-${removed} fjernet`);
    if (swapped > 0) noteParts.push(`${swapped} byttet`);
    if (modified > 0) noteParts.push(`${modified} endret`);

    const rooms = Array.from(
      new Set(
        group
          .map((g) => (g.targetSymbol || g.baseSymbol)?.metadata.room)
          .filter(Boolean)
      )
    );
    const roomSuffix = rooms.length === 1 ? ` (${rooms[0]})` : '';

    return {
      x: Math.round(centerX - width / 2),
      y: Math.round(centerY - height / 2),
      width,
      height,
      label: `Δ${startIdx + idx}`,
      note: `${noteParts.join(', ')}${roomSuffix}`,
    };
  });
}

/**
 * Genererer forslag til revisjonsskyer for én spesifikk etasje.
 */
export function generateSuggestedRevisionCloudsForFloor(
  baseRevision: Revision,
  targetRevision: Revision,
  floorId: string,
  customSymbols: CustomSymbol[],
  options?: { clusterDistancePx?: number; startIndex?: number }
): Omit<RevisionCloud, 'id'>[] {
  const diff = computeRevisionDiff(baseRevision, targetRevision, customSymbols);
  const floorItems = diff.items.filter((i) => i.floorId === floorId);
  return clusterItemsToClouds(floorItems, options);
}

/**
 * Genererer forslag til revisjonsskyer på tvers av ALLE etasjer med endringer.
 */
export function generateSuggestedRevisionCloudsAcrossFloors(
  baseRevision: Revision,
  targetRevision: Revision,
  customSymbols: CustomSymbol[],
  onlyFloorsMissingClouds = false
): {
  cloudsByFloor: Record<string, Omit<RevisionCloud, 'id'>[]>;
  totalClouds: number;
  changedPointCount: number;
  affectedFloorNames: string[];
} {
  const diff = computeRevisionDiff(baseRevision, targetRevision, customSymbols);
  const cloudsByFloor: Record<string, Omit<RevisionCloud, 'id'>[]> = {};
  let totalClouds = 0;
  let changedPointCount = 0;
  const affectedFloorNames: string[] = [];

  for (const fs of diff.floorSummaries) {
    if (fs.items.length === 0) continue;
    const targetFloor = targetRevision.floors.find((f) => f.id === fs.floorId);
    if (!targetFloor) continue;
    if (onlyFloorsMissingClouds && targetFloor.revisionClouds.length > 0) continue;

    const clouds = clusterItemsToClouds(fs.items, {
      startIndex: targetFloor.revisionClouds.length + 1,
    });
    if (clouds.length > 0) {
      cloudsByFloor[fs.floorId] = clouds;
      totalClouds += clouds.length;
      changedPointCount += fs.items.length;
      affectedFloorNames.push(fs.floorName);
    }
  }

  return {
    cloudsByFloor,
    totalClouds,
    changedPointCount,
    affectedFloorNames,
  };
}

/**
 * Finner siste godkjente revisjon før en gitt revisjon.
 */
export function findPreviousApprovedRevision(
  revisions: Revision[],
  activeRevisionId: string
): Revision | null {
  const activeIdx = revisions.findIndex((r) => r.id === activeRevisionId);
  const searchEnd = activeIdx > 0 ? activeIdx : revisions.length;
  for (let i = searchEnd - 1; i >= 0; i--) {
    if (revisions[i].status === 'approved' && revisions[i].id !== activeRevisionId) {
      return revisions[i];
    }
  }
  return null;
}

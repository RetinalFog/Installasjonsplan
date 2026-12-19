import { FloorPlan, PlacedSymbol, Revision } from '../types/project';

export interface BoardInfo {
  id: string;
  name: string;
  floorId: string;
  floorName: string;
  levelIndex: number;
  room?: string;
  symbol: PlacedSymbol;
}

export type BoardAssignmentSource =
  | 'explicit'
  | 'pointer'
  | 'direct-cable'
  | 'riser'
  | 'single-board'
  | 'none';

export interface ResolvedBoardAssignment {
  boardId: string | null;
  boardName: string;
  source: BoardAssignmentSource;
  sourceDetail?: string;
}

/**
 * Returnerer et tydelig, lesbart navn på et sikringsskap / fordeling.
 */
export function getBoardDisplayName(
  board: PlacedSymbol,
  fallbackIndex = 1
): string {
  const explicit = board.metadata.boardName?.trim();
  if (explicit) return explicit;
  const note = board.metadata.notes?.trim();
  if (note) return note;
  const circuit = board.metadata.circuit?.trim();
  if (circuit) return circuit;
  if (board.metadata.room?.trim()) {
    return `Sikringsskap (${board.metadata.room.trim()})`;
  }
  return `Sikringsskap ${fallbackIndex}`;
}

/**
 * Samler alle sikringsskap/fordelinger (distribution-board) på tvers av alle etasjer i revisjonen.
 */
export function collectRevisionBoards(revision: Revision): BoardInfo[] {
  const sortedFloors = [...revision.floors].sort(
    (a, b) => a.levelIndex - b.levelIndex
  );
  const boards: BoardInfo[] = [];
  let idx = 1;
  for (const floor of sortedFloors) {
    for (const sym of floor.symbols) {
      if (sym.symbolTypeId !== 'distribution-board') continue;
      boards.push({
        id: sym.id,
        name: getBoardDisplayName(sym, idx),
        floorId: floor.id,
        floorName: floor.name,
        levelIndex: floor.levelIndex,
        room: sym.metadata.room?.trim() || undefined,
        symbol: sym,
      });
      idx += 1;
    }
  }
  return boards;
}

/**
 * Finner effektivt sikringsskap (boardId + navn + kilde) for alle symboler på tvers av alle etasjer.
 *
 * Prioritet per symbol:
 *  1. Eksplisitt satt `symbol.metadata.boardId` (hvis skapet finnes)
 *  2. Arvet fra tilkoblet kurspeker (`CircuitPointer.targetBoardId`) i samme sløyfe (inkl. på tvers av etasjer via stigepunkt!)
 *  3. Arvet fra eksplisitt `boardId` på stigepunkt i samme sløyfe
 *  4. Arvet fra direkte kabeltilkobling til et sikringsskap (`distribution-board`) i samme sløyfe
 *  5. Arvet fra et annet tilkoblet symbol i samme sløyfe som har eksplisitt `boardId`
 *  6. Hvis prosjektet har nøyaktig 1 sikringsskap totalt, tilordnes ukoblede symboler dette skapet (`single-board`)
 *  7. Ellers (2+ skap og ikke tilkoblet/valgt): `boardId: null` ("Uten tildelt skap")
 *
 * Merk: Graf-traversering stopper ALLTID ved sikringsskap slik at ulike kurser fra samme skap aldri blør sammen.
 */
export function resolveRevisionBoardAssignments(
  revision: Revision
): Map<string, ResolvedBoardAssignment> {
  const boards = collectRevisionBoards(revision);
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const boardIds = new Set(boards.map((b) => b.id));

  // Build global node graph across all floors (nodeId = symbol.id | pointer.id | riser.id)
  const adj = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    if (!a || !b || a === b) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a)!.add(b);
    adj.get(b)!.add(a);
  };

  const symbolMap = new Map<string, { sym: PlacedSymbol; floor: FloorPlan }>();
  const pointerMap = new Map<
    string,
    { circuit: string; targetBoardId?: string | null; floorName: string }
  >();
  const riserMap = new Map<
    string,
    { label: string; pairId: string; boardId?: string | null; floorName: string }
  >();
  const risersByPairId = new Map<string, string[]>();

  for (const floor of revision.floors) {
    for (const sym of floor.symbols) {
      symbolMap.set(sym.id, { sym, floor });
    }
    for (const ptr of floor.circuitPointers) {
      pointerMap.set(ptr.id, {
        circuit: ptr.circuit,
        targetBoardId: ptr.targetBoardId,
        floorName: floor.name,
      });
    }
    for (const r of floor.risers) {
      riserMap.set(r.id, {
        label: r.label,
        pairId: r.pairId,
        boardId: r.boardId,
        floorName: floor.name,
      });
      if (!risersByPairId.has(r.pairId)) risersByPairId.set(r.pairId, []);
      risersByPairId.get(r.pairId)!.push(r.id);
    }
    for (const conn of floor.connections) {
      addEdge(conn.fromSymbolId, conn.toSymbolId);
    }
  }

  // Link paired risers across floors so board inheritance crosses floor boundaries seamlessly
  for (const ids of risersByPairId.values()) {
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        addEdge(ids[i], ids[j]);
      }
    }
  }

  // Find connected components of non-board nodes (boards act as walls/barriers)
  const visited = new Set<string>();
  const nodeComponentResolution = new Map<string, ResolvedBoardAssignment>();

  const allNonBoardNodeIds: string[] = [
    ...Array.from(symbolMap.keys()).filter((id) => !boardIds.has(id)),
    ...Array.from(pointerMap.keys()),
    ...Array.from(riserMap.keys()),
  ];

  for (const startId of allNonBoardNodeIds) {
    if (visited.has(startId)) continue;

    const compNodes: string[] = [];
    const adjacentBoards = new Set<string>();
    const queue = [startId];
    visited.add(startId);

    while (queue.length > 0) {
      const cur = queue.shift()!;
      compNodes.push(cur);
      const neighbors = adj.get(cur);
      if (!neighbors) continue;
      for (const nb of neighbors) {
        if (boardIds.has(nb)) {
          adjacentBoards.add(nb);
          continue; // NEVER traverse through a distribution board!
        }
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }

    // Determine inherited board for this connected loop
    let inherited: ResolvedBoardAssignment | null = null;

    // Priority A: CircuitPointer with targetBoardId
    for (const nid of compNodes) {
      const ptr = pointerMap.get(nid);
      if (ptr?.targetBoardId && boardById.has(ptr.targetBoardId)) {
        const b = boardById.get(ptr.targetBoardId)!;
        inherited = {
          boardId: b.id,
          boardName: b.name,
          source: 'pointer',
          sourceDetail: ptr.circuit?.trim()
            ? `Kurspeker ${ptr.circuit.trim()}`
            : 'Kurspeker',
        };
        break;
      }
    }

    // Priority B: Riser with explicit boardId
    if (!inherited) {
      for (const nid of compNodes) {
        const ris = riserMap.get(nid);
        if (ris?.boardId && boardById.has(ris.boardId)) {
          const b = boardById.get(ris.boardId)!;
          inherited = {
            boardId: b.id,
            boardName: b.name,
            source: 'riser',
            sourceDetail: ris.label?.trim() ? `Stigepunkt ${ris.label.trim()}` : 'Stigepunkt',
          };
          break;
        }
      }
    }

    // Priority C: Direct cable connection into a distribution board
    if (!inherited && adjacentBoards.size > 0) {
      const firstBoardId = Array.from(adjacentBoards)[0];
      const b = boardById.get(firstBoardId);
      if (b) {
        inherited = {
          boardId: b.id,
          boardName: b.name,
          source: 'direct-cable',
          sourceDetail: 'Direkte kabel fra skap',
        };
      }
    }

    // Priority D: Another symbol in the same connected loop with explicit boardId
    if (!inherited) {
      for (const nid of compNodes) {
        const entry = symbolMap.get(nid);
        const explicitId = entry?.sym.metadata.boardId;
        if (explicitId && boardById.has(explicitId)) {
          const b = boardById.get(explicitId)!;
          inherited = {
            boardId: b.id,
            boardName: b.name,
            source: 'direct-cable',
            sourceDetail: 'Tilkoblet komponent på kursen',
          };
          break;
        }
      }
    }

    if (inherited) {
      for (const nid of compNodes) {
        nodeComponentResolution.set(nid, inherited);
      }
    }
  }

  // Produce final assignment per symbol
  const result = new Map<string, ResolvedBoardAssignment>();
  const singleBoard = boards.length === 1 ? boards[0] : null;

  for (const [symId, { sym }] of symbolMap.entries()) {
    if (boardIds.has(symId)) {
      const selfBoard = boardById.get(symId)!;
      result.set(symId, {
        boardId: selfBoard.id,
        boardName: selfBoard.name,
        source: 'explicit',
        sourceDetail: 'Eget skap',
      });
      continue;
    }

    // 1. Explicit boardId on the symbol itself
    const explicitId = sym.metadata.boardId;
    if (explicitId && boardById.has(explicitId)) {
      const b = boardById.get(explicitId)!;
      result.set(symId, {
        boardId: b.id,
        boardName: b.name,
        source: 'explicit',
        sourceDetail: 'Valgt manuelt',
      });
      continue;
    }

    // 2. Inherited via connected pointer / riser / cable loop
    const fromLoop = nodeComponentResolution.get(symId);
    if (fromLoop) {
      result.set(symId, fromLoop);
      continue;
    }

    // 3. Fallback when project only has a single distribution board
    if (singleBoard) {
      result.set(symId, {
        boardId: singleBoard.id,
        boardName: singleBoard.name,
        source: 'single-board',
        sourceDetail: 'Eneste skap i prosjektet',
      });
      continue;
    }

    // 4. Multiple boards (or 0 boards) and unconnected
    result.set(symId, {
      boardId: null,
      boardName: boards.length > 1 ? 'Uten tildelt skap' : 'Standard fordeling',
      source: 'none',
    });
  }

  return result;
}

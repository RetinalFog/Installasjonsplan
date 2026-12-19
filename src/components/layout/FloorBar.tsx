import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Crosshair,
  Layers,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';

interface FloorBarProps {
  onNotify: (msg: string) => void;
}

export const FloorBar: React.FC<FloorBarProps> = ({ onNotify }) => {
  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const activeTool = useProjectStore((s) => s.activeTool);
  const diffMode = useProjectStore((s) => s.diffMode);

  const setActiveFloor = useProjectStore((s) => s.setActiveFloor);
  const addFloor = useProjectStore((s) => s.addFloor);
  const renameFloor = useProjectStore((s) => s.renameFloor);
  const deleteFloor = useProjectStore((s) => s.deleteFloor);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);

  const [addOpen, setAddOpen] = useState(false);
  const [newFloorName, setNewFloorName] = useState('');
  const [newFloorPos, setNewFloorPos] = useState<'above' | 'below'>('above');
  const [copyWallsMode, setCopyWallsMode] = useState<'outer' | 'all' | 'none'>('outer');
  const [editingFloorId, setEditingFloorId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const activeRevision = useMemo(() => {
    const targetId =
      diffMode.enabled && diffMode.targetRevisionId
        ? diffMode.targetRevisionId
        : project.activeRevisionId;
    return (
      project.revisions.find((r) => r.id === targetId) ||
      project.revisions[project.revisions.length - 1]
    );
  }, [project.revisions, project.activeRevisionId, diffMode]);

  const sortedFloors = useMemo(
    () => [...activeRevision.floors].sort((a, b) => a.levelIndex - b.levelIndex),
    [activeRevision.floors]
  );

  const activeFloor = getActiveFloorFromRevision(
    activeRevision,
    project.activeFloorId
  );

  const isReadOnly = activeRevision.status === 'approved' || diffMode.enabled;
  const otherFloors = sortedFloors.filter((f) => f.id !== activeFloor.id);

  const wallCopyCounts = useMemo(() => {
    const allCount = activeFloor.walls.length;
    if (allCount === 0) return { outer: 0, all: 0 };
    const maxThick = Math.max(...activeFloor.walls.map((w) => w.thickness));
    const outerCount = activeFloor.walls.filter(
      (w) => w.thickness >= Math.max(1, maxThick - 1)
    ).length;
    return { outer: outerCount, all: allCount };
  }, [activeFloor.walls]);

  const handleOpenAdd = () => {
    const maxLevel = sortedFloors[sortedFloors.length - 1]?.levelIndex ?? 0;
    setNewFloorPos('above');
    setNewFloorName(`${maxLevel + 2}. etasje`);
    setCopyWallsMode(activeFloor.walls.length > 0 ? 'outer' : 'none');
    setAddOpen(true);
  };

  const handleCreateFloor = (e: React.FormEvent) => {
    e.preventDefault();
    const created = addFloor(newFloorName, newFloorPos, copyWallsMode);
    if (created) {
      const wallInfo =
        created.walls.length > 0
          ? ` med ${created.walls.length} kopierte vegger`
          : ' (uten vegger)';
      onNotify(
        `Opprettet «${created.name}»${wallInfo} og samme referansepunkt (${created.originPoint.x}, ${created.originPoint.y}).`
      );
    }
    setAddOpen(false);
  };

  return (
    <div
      className="min-h-10 safe-bar-x bg-slate-50/85 backdrop-blur-md border-b border-slate-200/80 sm:px-3 py-1 md:py-0 flex flex-col md:flex-row md:items-center md:justify-between gap-1 md:gap-2 z-20 shrink-0"
    >
      {/* Left: Floor Tabs + Add Floor */}
      <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 py-0.5">
        <span className="hidden lg:inline text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 shrink-0">
          Etasjer:
        </span>
        {sortedFloors.map((floor) => {
          const isActive = floor.id === activeFloor.id;
          const isEditing = editingFloorId === floor.id;

          if (isEditing) {
            return (
              <form
                key={floor.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  renameFloor(floor.id, editName);
                  setEditingFloorId(null);
                }}
                className="flex items-center gap-1 shrink-0"
              >
                <input
                  type="text"
                  autoFocus
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onBlur={() => {
                    if (editName.trim()) renameFloor(floor.id, editName);
                    setEditingFloorId(null);
                  }}
                  className="w-28 px-2 py-0.5 text-xs font-semibold border border-blue-400 rounded bg-white focus:outline-none"
                />
              </form>
            );
          }

          return (
            <div
              key={floor.id}
              className={`group h-7 flex items-center gap-1 px-2.5 rounded-lg text-xs font-semibold border transition shrink-0 ${
                isActive
                  ? 'bg-white border-blue-400 text-blue-800 shadow-sm'
                  : 'bg-transparent border-transparent text-slate-600 hover:bg-white/80 hover:border-slate-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setActiveFloor(floor.id)}
                onDoubleClick={() => {
                  setEditingFloorId(floor.id);
                  setEditName(floor.name);
                }}
                className="flex items-center gap-1.5"
                title="Klikk for å bytte etasje (dobbeltklikk for å gi nytt navn)"
              >
                <span>{floor.name}</span>
                <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-500 font-medium">
                  {floor.symbols.length}
                </span>
              </button>

              {isActive && !diffMode.enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingFloorId(floor.id);
                    setEditName(floor.name);
                  }}
                  className="p-0.5 text-slate-400 hover:text-blue-600 rounded"
                  title="Gi etasje nytt navn"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}

              {isActive && !isReadOnly && sortedFloors.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        `Slette «${floor.name}» og alle symboler/vegger i denne etasjen?`
                      )
                    ) {
                      deleteFloor(floor.id);
                      onNotify(`Slettet «${floor.name}».`);
                    }
                  }}
                  className="p-0.5 text-slate-400 hover:text-red-600 rounded"
                  title="Slett etasje"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        {/* Add floor button */}
        {!isReadOnly && (
          <button
            type="button"
            onClick={handleOpenAdd}
            className="h-7 flex items-center gap-1 px-2.5 rounded-lg border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/50 text-xs font-semibold text-slate-600 hover:text-blue-700 transition shrink-0"
            title="Legg til ny etasje"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ny etasje</span>
          </button>
        )}
      </div>

      {/* Right: Kalkerpapir (Underlag) + Lås bygning (L) + Referansepunkt (O) – single compact line on mobile! */}
      <div className="flex items-center md:justify-end gap-1.5 sm:gap-2 shrink-0 overflow-x-auto pb-0.5 md:pb-0">
        {otherFloors.length > 0 && (
          <div className="h-7 inline-flex items-center gap-1.5 bg-white/90 hover:bg-white border border-slate-200/90 rounded-xl px-2.5 text-xs shrink-0 whitespace-nowrap transition">
            <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="hidden xl:inline text-slate-500 font-medium leading-none">
              Kalkerpapir:
            </span>
            <span className="relative inline-flex items-center gap-1 font-semibold text-slate-700 leading-none">
              <span>
                {viewSettings.overlayFloorId
                  ? `Underlag: ${
                      otherFloors.find((f) => f.id === viewSettings.overlayFloorId)
                        ?.name || 'På'
                    }`
                  : 'Underlag: Av'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                aria-label="Velg kalkerpapir-underlag"
                value={viewSettings.overlayFloorId || ''}
                onChange={(e) =>
                  updateViewSettings({ overlayFloorId: e.target.value || null })
                }
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                title="Vis en annen etasje svakt gjennomsiktig under aktiv etasje (linet opp via referansepunkt)"
              >
                <option value="">Underlag: Av</option>
                {otherFloors.map((f) => (
                  <option key={f.id} value={f.id}>
                    Underlag: {f.name}
                  </option>
                ))}
              </select>
            </span>
            {viewSettings.overlayFloorId && (
              <input
                type="range"
                min={0.1}
                max={0.65}
                step={0.05}
                value={viewSettings.overlayOpacity ?? 0.28}
                onChange={(e) =>
                  updateViewSettings({
                    overlayOpacity: parseFloat(e.target.value),
                  })
                }
                className="w-12 sm:w-14 accent-blue-600 cursor-pointer"
                title="Gjennomsiktighet på underlagsetasje"
              />
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            const nextLocked = !Boolean(viewSettings.lockArchitecture);
            updateViewSettings({ lockArchitecture: nextLocked });
            onNotify(
              nextLocked
                ? 'Bygning låst – vegger, dører, vindu og romsoner kan ikke merkes eller endres.'
                : 'Bygning låst opp – vegger, dører, vindu og romsoner kan nå redigeres.'
            );
          }}
          className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-semibold leading-none transition shrink-0 whitespace-nowrap ${
            viewSettings.lockArchitecture
              ? 'bg-amber-500 border-amber-600 text-white shadow-sm hover:bg-amber-600'
              : 'bg-white/90 border-slate-200/90 text-slate-700 hover:bg-white'
          }`}
          title={
            viewSettings.lockArchitecture
              ? 'Bygningen er låst (vegger, dører, vindu og romsoner er beskyttet). Klikk for å låse opp (L).'
              : 'Lås bygningen så du unngår å merke eller flytte vegger, dører, vindu og romsoner (L).'
          }
        >
          {viewSettings.lockArchitecture ? (
            <Lock className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Unlock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          )}
          <span>{viewSettings.lockArchitecture ? 'Bygning låst' : 'Lås bygning'}</span>
          <kbd
            className={`hidden lg:inline-flex items-center justify-center px-1 h-4 rounded text-[10px] font-mono ${
              viewSettings.lockArchitecture
                ? 'bg-amber-600 text-amber-100'
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            L
          </kbd>
        </button>

        <button
          type="button"
          onClick={() =>
            setActiveTool(activeTool === 'origin' ? 'select' : 'origin')
          }
          className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-semibold leading-none transition shrink-0 whitespace-nowrap ${
            activeTool === 'origin'
              ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
              : 'bg-white/90 border-slate-200/90 text-slate-700 hover:bg-white'
          }`}
          title="Sett felles referansepunkt ⊕ (f.eks. et ytterhjørne) for å line opp etasjene (O)"
        >
          <Crosshair className="w-3.5 h-3.5 shrink-0" />
          <span>Referanse</span>
          <kbd
            className={`hidden lg:inline-flex items-center justify-center px-1 h-4 rounded text-[10px] font-mono ${
              activeTool === 'origin'
                ? 'bg-blue-700 text-blue-100'
                : 'bg-slate-100 text-slate-500 border border-slate-200'
            }`}
          >
            O
          </kbd>
        </button>
      </div>
      {/* Add Floor Modal – rendered via portal directly on document.body so backdrop-filter on FloorBar never clips fixed positioning on Android/mobile! */}
      {addOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setAddOpen(false)}
            className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleCreateFloor}
              className="w-full max-w-sm max-h-[90dvh] flex flex-col bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Layers className="w-4 h-4" />
                  </div>
                  <span className="font-bold text-sm text-slate-900">
                    Legg til ny etasje
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700"
                  title="Lukk"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3.5 overflow-y-auto overscroll-contain">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const maxL = sortedFloors[sortedFloors.length - 1]?.levelIndex ?? 0;
                      setNewFloorPos('above');
                      setNewFloorName(`${maxL + 2}. etasje`);
                    }}
                    className={`py-2 rounded-xl border text-xs font-semibold transition ${
                      newFloorPos === 'above'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Over (↑)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const minL = sortedFloors[0]?.levelIndex ?? 0;
                      setNewFloorPos('below');
                      setNewFloorName(minL <= 0 ? 'Kjeller' : `${minL}. etasje`);
                    }}
                    className={`py-2 rounded-xl border text-xs font-semibold transition ${
                      newFloorPos === 'below'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    Under (↓)
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Navn på etasje
                  </label>
                  <input
                    type="text"
                    autoFocus
                    required
                    value={newFloorName}
                    onChange={(e) => setNewFloorName(e.target.value)}
                    placeholder="f.eks. 3. etasje eller Kjeller"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-600">
                    Kopier vegger fra {activeFloor.name}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      disabled={wallCopyCounts.outer === 0}
                      onClick={() => setCopyWallsMode('outer')}
                      className={`py-2 px-1.5 rounded-xl border text-[11px] font-semibold transition disabled:opacity-40 ${
                        copyWallsMode === 'outer'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Yttervegger ({wallCopyCounts.outer})
                    </button>
                    <button
                      type="button"
                      disabled={wallCopyCounts.all === 0}
                      onClick={() => setCopyWallsMode('all')}
                      className={`py-2 px-1.5 rounded-xl border text-[11px] font-semibold transition disabled:opacity-40 ${
                        copyWallsMode === 'all'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Alle ({wallCopyCounts.all})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCopyWallsMode('none')}
                      className={`py-2 px-1.5 rounded-xl border text-[11px] font-semibold transition ${
                        copyWallsMode === 'none'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Ingen (tom)
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setAddOpen(false)}
                    className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    Avbryt
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm"
                  >
                    Opprett etasje
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

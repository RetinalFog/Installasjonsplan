import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUpRight,
  BoxSelect,
  Cloud,
  DoorOpen,
  Hand,
  ImagePlus,
  LayoutGrid,
  MessageSquarePlus,
  MousePointer2,
  MoveHorizontal,
  PanelLeft,
  PenLine,
  Plus,
  Ruler,
  Search,
  Spline,
  Square,
  Trash2,
  Type,
  X,
  Zap,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { getAllSymbols } from '../../data/symbols';
import { ToolType } from '../../types/project';
import { APP_REPO_URL } from '../../version';

interface LeftToolbarProps {
  onOpenBackgroundModal: () => void;
  onOpenCustomSymbolModal: () => void;
  hiddenOnDesktop?: boolean;
  onHideDesktop?: () => void;
}

export const LeftToolbar: React.FC<LeftToolbarProps> = ({
  onOpenBackgroundModal,
  onOpenCustomSymbolModal,
  hiddenOnDesktop = false,
  onHideDesktop,
}) => {
  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const activeTool = useProjectStore((s) => s.activeTool);
  const activeSymbolTypeId = useProjectStore((s) => s.activeSymbolTypeId);
  const multiSelectMode = useProjectStore((s) => s.multiSelectMode);
  const selectedSymbolIds = useProjectStore((s) => s.selectedSymbolIds);
  const diffMode = useProjectStore((s) => s.diffMode);

  const isArchitectureLocked = Boolean(viewSettings.lockArchitecture);

  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const setActiveSymbolTypeId = useProjectStore((s) => s.setActiveSymbolTypeId);
  const setMultiSelectMode = useProjectStore((s) => s.setMultiSelectMode);
  const deleteCustomSymbol = useProjectStore((s) => s.deleteCustomSymbol);

  const [symbolSearch, setSymbolSearch] = useState('');
  const [mobileSheet, setMobileSheet] = useState<'symbols' | 'draw' | null>(null);

  const activeRevision =
    project.revisions.find((r) => r.id === project.activeRevisionId) ||
    project.revisions[project.revisions.length - 1];
  const isReadOnly = activeRevision.status === 'approved' || diffMode.enabled;

  const allSymbols = useMemo(
    () => getAllSymbols(project.customSymbols),
    [project.customSymbols]
  );

  const filteredSymbols = useMemo(() => {
    const q = symbolSearch.trim().toLowerCase();
    if (!q) return allSymbols;
    return allSymbols.filter(
      (s) =>
        s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q)
    );
  }, [allSymbols, symbolSearch]);

  const tools: {
    id: ToolType;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
    writeRequired?: boolean;
    architectureTool?: boolean;
  }[] = [
    { id: 'select', label: 'Velg', shortcut: 'V', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
    { id: 'pan', label: 'Panorer', shortcut: 'H', icon: <Hand className="w-3.5 h-3.5" /> },
    { id: 'wall', label: 'Vegg', shortcut: 'W', icon: <PenLine className="w-3.5 h-3.5" />, writeRequired: true, architectureTool: true },
    { id: 'door', label: 'Dør', shortcut: 'D', icon: <DoorOpen className="w-3.5 h-3.5" />, writeRequired: true, architectureTool: true },
    { id: 'window', label: 'Vindu', shortcut: 'N', icon: <Square className="w-3.5 h-3.5" />, writeRequired: true, architectureTool: true },
    {
      id: 'room',
      label: 'Rom',
      shortcut: 'B',
      icon: <LayoutGrid className="w-3.5 h-3.5" />,
      writeRequired: true,
      architectureTool: true,
    },
    {
      id: 'connection',
      label: 'Kabling',
      shortcut: 'K',
      icon: <Spline className="w-3.5 h-3.5" />,
      writeRequired: true,
    },
    {
      id: 'circuitPointer',
      label: 'Kurspeker',
      shortcut: 'P',
      icon: <ArrowUpRight className="w-3.5 h-3.5" />,
      writeRequired: true,
    },
    {
      id: 'riser',
      label: 'Før opp',
      shortcut: 'E',
      icon: <ArrowUpDown className="w-3.5 h-3.5" />,
      writeRequired: true,
    },
    {
      id: 'revisionCloud',
      label: 'Rev.sky',
      shortcut: 'S',
      icon: <Cloud className="w-3.5 h-3.5" />,
      writeRequired: true,
    },
    {
      id: 'text',
      label: 'Tekst',
      shortcut: 'T',
      icon: <Type className="w-3.5 h-3.5" />,
      writeRequired: true,
    },
    {
      id: 'measure',
      label: 'Målebånd',
      shortcut: 'U',
      icon: <MoveHorizontal className="w-3.5 h-3.5" />,
    },
    { id: 'scale', label: 'Skala', shortcut: 'M', icon: <Ruler className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      {/* DESKTOP LEFT SIDEBAR */}
      <aside
        className={`${
          hiddenOnDesktop ? 'hidden' : 'hidden md:flex'
        } flex-col w-[268px] safe-sidebar-left bg-white/90 backdrop-blur-md border-r border-slate-200/80 shrink-0 z-20 overflow-hidden [@media(max-height:640px)]:overflow-y-auto overscroll-contain`}
      >
        {/* Drawing Tools Grid */}
        <div className="p-3 border-b border-slate-200/80 shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Verktøy
            </span>
            {onHideDesktop && (
              <button
                type="button"
                onClick={onHideDesktop}
                className="p-1 -mr-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                title="Skjul venstre verktøypanel"
                aria-label="Skjul venstre verktøypanel"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {tools.map((tool) => {
              const lockedByBuilding = Boolean(
                tool.architectureTool && isArchitectureLocked
              );
              const disabled = Boolean(
                (tool.writeRequired && isReadOnly) || lockedByBuilding
              );
              const isActive = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setActiveTool(tool.id)}
                  title={
                    lockedByBuilding
                      ? `${tool.label} er låst – klikk «Bygning låst» (L) for å låse opp`
                      : `${tool.label} (${tool.shortcut})`
                  }
                  className={`flex items-center justify-between gap-1 px-1.5 py-1.5 rounded-xl text-xs font-medium border transition ${
                    isActive
                      ? 'bg-blue-50 border-blue-400 text-blue-800 shadow-sm'
                      : 'bg-white/90 border-slate-200/90 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                  } disabled:opacity-40 disabled:cursor-not-allowed`}
                >
                  <span className="flex items-center gap-1 min-w-0">
                    <span className={`shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-500'}`}>
                      {tool.icon}
                    </span>
                    <span className="truncate">{tool.label}</span>
                  </span>
                  <kbd
                    className={`hidden md:inline-flex items-center justify-center px-1 min-w-[18px] h-[18px] rounded text-[10px] font-mono font-bold border shrink-0 ${
                      isActive
                        ? 'bg-blue-100 border-blue-300 text-blue-800'
                        : 'bg-slate-100 border-slate-200 text-slate-500'
                    }`}
                  >
                    {tool.shortcut}
                  </kbd>
                </button>
              );
            })}

            <button
              type="button"
              disabled={isReadOnly}
              onClick={onOpenBackgroundModal}
              className="col-span-2 flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200/90 bg-slate-50/80 text-slate-700 hover:bg-blue-50/60 hover:border-blue-300 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
              title="Last opp PDF eller bilde som bakgrunnstegning"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600" />
              <span>Last opp PDF / Bilde</span>
            </button>
          </div>
        </div>

        {/* Symbol Library */}
        <div className="flex-1 flex flex-col min-h-0 p-3 [@media(max-height:640px)]:flex-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Elektrosymboler
            </span>
            <button
              type="button"
              onClick={onOpenCustomSymbolModal}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700"
              title="Last opp eget symbol (SVG/PNG)"
            >
              <Plus className="w-3.5 h-3.5" />
              Eget
            </button>
          </div>

          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={symbolSearch}
              onChange={(e) => setSymbolSearch(e.target.value)}
              placeholder="Søk symbol..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain space-y-1 pr-0.5 [@media(max-height:640px)]:overflow-visible [@media(max-height:640px)]:flex-none">
            {filteredSymbols.map((sym) => {
              const isSelected =
                activeTool === 'symbol' && activeSymbolTypeId === sym.id;
              return (
                <div
                  key={sym.id}
                  className={`group flex items-center gap-2 p-1.5 rounded-lg border transition ${
                    isSelected
                      ? 'bg-blue-50 border-blue-400 shadow-sm'
                      : 'bg-white border-transparent hover:bg-slate-50 hover:border-slate-200'
                  } ${isReadOnly ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}
                  onClick={() => setActiveSymbolTypeId(sym.id)}
                >
                  <img
                    src={sym.dataUrl}
                    alt={sym.name}
                    className="w-8 h-8 rounded bg-white symbol-preview-chip border border-slate-100 p-0.5 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-800 truncate">
                      {sym.name}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {sym.category}
                    </div>
                  </div>
                  {sym.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCustomSymbol(sym.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 rounded"
                      title="Slett eget symbol"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenCustomSymbolModal}
            className="mt-2.5 w-full py-2 px-3 rounded-lg border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/50 text-xs font-medium text-slate-600 hover:text-blue-700 flex items-center justify-center gap-1.5 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Legg til eget symbol
          </button>

          <a
            href={`${APP_REPO_URL}/issues/new`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 w-full py-1.5 px-2.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-blue-700 hover:bg-slate-100/80 flex items-center justify-center gap-1.5 transition"
            title="Åpner GitHub Issues for å melde inn feil eller forslag"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
            <span>Rapporter feil eller forbedringsforslag</span>
          </a>
        </div>
      </aside>

      {/* MOBILE FLOATING BOTTOM TOOLBAR (matching translucent frosted glass with zoom bar!) */}
      <div className="md:hidden fixed safe-floating-bottom left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 bg-white/65 backdrop-blur-md border border-slate-300/60 ring-1 ring-white/60 shadow-lg rounded-2xl px-1.5 py-1.5 max-w-[96vw]">
        <button
          type="button"
          onClick={() => {
            setMultiSelectMode(false);
            setActiveTool('select');
            setMobileSheet(null);
          }}
          className={`flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium ${
            activeTool === 'select' && !multiSelectMode && !mobileSheet
              ? 'bg-blue-600 text-white'
              : 'text-slate-700'
          }`}
        >
          <MousePointer2 className="w-4 h-4 mb-0.5" />
          Velg
        </button>

        <button
          type="button"
          onClick={() => {
            setMultiSelectMode(false);
            setActiveTool('pan');
            setMobileSheet(null);
          }}
          className={`flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium ${
            activeTool === 'pan' && !multiSelectMode && !mobileSheet
              ? 'bg-blue-600 text-white'
              : 'text-slate-700'
          }`}
          title="Kun panorering – flytt tegningen uten å flytte symboler"
        >
          <Hand className="w-4 h-4 mb-0.5" />
          Panorer
        </button>

        <button
          type="button"
          disabled={isReadOnly}
          onClick={() => {
            setMobileSheet(null);
            setMultiSelectMode(!multiSelectMode);
          }}
          className={`flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium disabled:opacity-40 ${
            multiSelectMode || selectedSymbolIds.length >= 2
              ? 'bg-blue-600 text-white shadow-sm'
              : 'text-slate-700'
          }`}
          title="Velg flere symboler for å justere på linje eller fordele symmetrisk"
        >
          <BoxSelect className="w-4 h-4 mb-0.5" />
          <span>
            {selectedSymbolIds.length >= 2
              ? `${selectedSymbolIds.length} valgt`
              : 'Flere'}
          </span>
        </button>

        <button
          type="button"
          disabled={isReadOnly}
          onClick={() =>
            setMobileSheet(mobileSheet === 'symbols' ? null : 'symbols')
          }
          className={`flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium disabled:opacity-40 ${
            activeTool === 'symbol' || mobileSheet === 'symbols'
              ? 'bg-blue-600 text-white'
              : 'text-slate-700'
          }`}
        >
          <Zap className="w-4 h-4 mb-0.5" />
          Symboler
        </button>

        <button
          type="button"
          disabled={isReadOnly}
          onClick={() => setMobileSheet(mobileSheet === 'draw' ? null : 'draw')}
          className={`flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium disabled:opacity-40 ${
            [
              'wall',
              'door',
              'window',
              'room',
              'connection',
              'circuitPointer',
              'riser',
              'origin',
              'revisionCloud',
              'text',
              'measure',
              'scale',
            ].includes(activeTool) ||
            mobileSheet === 'draw'
              ? 'bg-blue-600 text-white'
              : 'text-slate-700'
          }`}
        >
          <PenLine className="w-4 h-4 mb-0.5" />
          Tegn
        </button>

        <button
          type="button"
          disabled={isReadOnly}
          onClick={() => {
            setMobileSheet(null);
            onOpenBackgroundModal();
          }}
          className="flex flex-col items-center px-2 sm:px-2.5 py-1 rounded-xl text-[10px] sm:text-[11px] font-medium text-slate-700 disabled:opacity-40"
        >
          <ImagePlus className="w-4 h-4 mb-0.5 text-slate-600" />
          PDF
        </button>
      </div>

      {/* MOBILE SLIDE-UP DRAWER FOR SYMBOLS OR DRAWING TOOLS (translucent frosted glass so canvas stays visible behind!) */}
      {mobileSheet && (
        <div className="md:hidden fixed inset-x-0 safe-floating-sheet z-30 px-3">
          <div className="bg-white/75 backdrop-blur-md rounded-2xl shadow-2xl border border-white/70 ring-1 ring-slate-200/75 p-3 max-h-[46vh] flex flex-col">
            <div className="flex items-center justify-between mb-2.5">
              <span className="font-semibold text-sm text-slate-900">
                {mobileSheet === 'symbols' ? 'Velg elektrosymbol' : 'Tegneverktøy'}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet(null)}
                className="p-1 rounded-lg bg-white/70 hover:bg-white text-slate-600 border border-slate-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {mobileSheet === 'symbols' ? (
              <div className="overflow-y-auto grid grid-cols-2 gap-2 pb-1">
                {allSymbols.map((sym) => (
                  <button
                    key={sym.id}
                    type="button"
                    onClick={() => {
                      setActiveSymbolTypeId(sym.id);
                      setMobileSheet(null);
                    }}
                    className={`flex items-center gap-2 p-2 rounded-xl border text-left transition ${
                      activeTool === 'symbol' && activeSymbolTypeId === sym.id
                        ? 'bg-blue-50/85 border-blue-400 shadow-sm'
                        : 'bg-white/60 hover:bg-white/80 border-slate-200/80'
                    }`}
                  >
                    <img
                      src={sym.dataUrl}
                      alt={sym.name}
                      className="w-8 h-8 rounded bg-white/90 symbol-preview-chip p-0.5 shrink-0 object-contain"
                    />
                    <span className="text-xs font-medium text-slate-900 line-clamp-2">
                      {sym.name}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheet(null);
                    onOpenCustomSymbolModal();
                  }}
                  className="col-span-2 py-2 rounded-xl border border-dashed border-slate-300/90 bg-white/55 hover:bg-white/80 text-xs font-semibold text-blue-700 flex items-center justify-center gap-1 transition"
                >
                  <Plus className="w-4 h-4" />
                  Legg til eget symbol
                </button>
              </div>
            ) : (
              <div className="overflow-y-auto grid grid-cols-2 gap-2 pb-1">
                {tools.map((tool) => {
                  const lockedByBuilding = Boolean(
                    tool.architectureTool && isArchitectureLocked
                  );
                  const disabled = Boolean(
                    (tool.writeRequired && isReadOnly) || lockedByBuilding
                  );
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        setActiveTool(tool.id);
                        setMobileSheet(null);
                      }}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                        activeTool === tool.id
                          ? 'bg-blue-50/85 border-blue-400 text-blue-900 shadow-sm'
                          : 'bg-white/60 hover:bg-white/80 border-slate-200/80 text-slate-800'
                      }`}
                    >
                      {tool.icon}
                      <span>{tool.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};

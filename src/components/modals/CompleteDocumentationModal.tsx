import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  Flame,
  GitCompare,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Loader2,
  Package,
  Plug,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  CompleteDocOptions,
  generateCompleteDocumentationPdf,
} from '../../utils/completeDocUtils';
import {
  collectRevisionPhotoEntries,
  compressPhotoFile,
} from '../../utils/photoReportUtils';
import { buildCircuitSchedule } from '../../utils/scheduleUtils';

interface CompleteDocumentationModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const CompleteDocumentationModal: React.FC<CompleteDocumentationModalProps> = ({
  open,
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const updateSettings = useProjectStore((s) => s.updateSettings);

  const activeRevision = useMemo(
    () =>
      project.revisions.find((r) => r.id === project.activeRevisionId) ||
      project.revisions[project.revisions.length - 1],
    [project.revisions, project.activeRevisionId]
  );

  const sortedFloors = useMemo(
    () => [...activeRevision.floors].sort((a, b) => a.levelIndex - b.levelIndex),
    [activeRevision.floors]
  );

  const stats = useMemo(() => {
    const totalPoints = sortedFloors.reduce((acc, f) => acc + f.symbols.length, 0);
    const heatingCables = sortedFloors.reduce(
      (acc, f) =>
        acc + f.symbols.filter((s) => s.symbolTypeId === 'heating-cable').length,
      0
    );
    const rooms = sortedFloors.reduce((acc, f) => acc + (f.rooms?.length || 0), 0);
    const photos = collectRevisionPhotoEntries(
      activeRevision,
      project.customSymbols
    ).length;
    const circuits = buildCircuitSchedule(activeRevision, project.customSymbols).length;
    return {
      floors: sortedFloors.length,
      totalPoints,
      heatingCables,
      rooms,
      photos,
      circuits,
      revisions: project.revisions.length,
    };
  }, [sortedFloors, activeRevision, project.customSymbols, project.revisions.length]);

  const [documentTitle, setDocumentTitle] = useState('Sluttdokumentasjon – Elektroanlegg');
  const [includeCover, setIncludeCover] = useState(true);
  const [includeToc, setIncludeToc] = useState(true);
  const [includeFloorDrawings, setIncludeFloorDrawings] = useState(true);
  const [selectedFloorIds, setSelectedFloorIds] = useState<string[]>([]);
  const [includeCircuitSchedule, setIncludeCircuitSchedule] = useState(true);
  const [includeInspectionProtocol, setIncludeInspectionProtocol] = useState(true);
  const [includeHeatingCables, setIncludeHeatingCables] = useState(true);
  const [includeProgressReport, setIncludeProgressReport] = useState(true);
  const [includePhotoReport, setIncludePhotoReport] = useState(true);
  const [includeRevisionChanges, setIncludeRevisionChanges] = useState(true);
  const [includeBolignorm, setIncludeBolignorm] = useState(true);
  const [includeProductList, setIncludeProductList] = useState(true);

  const [showBackgroundOnDrawings, setShowBackgroundOnDrawings] = useState(true);
  const [showRoomsOnDrawings, setShowRoomsOnDrawings] = useState(true);
  const [showCircuitLabelsOnDrawings, setShowCircuitLabelsOnDrawings] = useState(true);
  const [showElNumbersOnDrawings, setShowElNumbersOnDrawings] = useState(false);
  const [showTextNotesOnDrawings, setShowTextNotesOnDrawings] = useState(true);

  const [generating, setGenerating] = useState(false);

  // Sync sensible defaults when modal opens
  useEffect(() => {
    if (!open) return;
    setSelectedFloorIds(sortedFloors.map((f) => f.id));
    setIncludeHeatingCables(stats.heatingCables > 0);
    setIncludePhotoReport(stats.photos > 0);
    setIncludeRevisionChanges(stats.revisions >= 2);
    setIncludeBolignorm(stats.rooms > 0);
    setShowBackgroundOnDrawings(viewSettings.showBackground !== false);
    setShowRoomsOnDrawings(viewSettings.showRooms !== false);
    setShowCircuitLabelsOnDrawings(viewSettings.showCircuit);
    setShowElNumbersOnDrawings(viewSettings.showElNumber);
    setShowTextNotesOnDrawings(viewSettings.showTextNotes !== false);
  }, [
    open,
    sortedFloors,
    stats.heatingCables,
    stats.photos,
    stats.revisions,
    stats.rooms,
    viewSettings.showBackground,
    viewSettings.showRooms,
    viewSettings.showCircuit,
    viewSettings.showElNumber,
    viewSettings.showTextNotes,
  ]);

  if (!open) return null;

  const selectedSectionCount = [
    includeCover,
    includeToc,
    includeFloorDrawings && selectedFloorIds.length > 0,
    includeCircuitSchedule,
    includeInspectionProtocol,
    includeHeatingCables,
    includeProgressReport,
    includePhotoReport,
    includeRevisionChanges,
    includeBolignorm,
    includeProductList,
  ].filter(Boolean).length;

  const handleToggleFloor = (floorId: string) => {
    setSelectedFloorIds((prev) =>
      prev.includes(floorId)
        ? prev.filter((id) => id !== floorId)
        : [...prev, floorId]
    );
  };

  const handleSelectAll = (val: boolean) => {
    setIncludeCover(val);
    setIncludeToc(val);
    setIncludeFloorDrawings(val);
    if (val) setSelectedFloorIds(sortedFloors.map((f) => f.id));
    setIncludeCircuitSchedule(val);
    setIncludeInspectionProtocol(val);
    setIncludeHeatingCables(val);
    setIncludeProgressReport(val);
    setIncludePhotoReport(val);
    setIncludeRevisionChanges(val);
    setIncludeBolignorm(val);
    setIncludeProductList(val);
  };

  const handleQuickCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhotoFile(file, 1400, 0.82);
      updateSettings({ coverImageDataUrl: dataUrl });
      onNotify('Forsidebilde lagret i prosjektet.');
    } catch {
      onNotify('Kunne ikke laste opp forsidebilde.');
    }
  };

  const handleGenerate = async () => {
    if (selectedSectionCount === 0) return;
    setGenerating(true);
    try {
      const opts: CompleteDocOptions = {
        documentTitle: documentTitle.trim() || 'Sluttdokumentasjon – Elektroanlegg',
        includeCover,
        includeToc,
        includeFloorDrawings,
        selectedFloorIds,
        includeCircuitSchedule,
        includeInspectionProtocol,
        includeHeatingCables,
        includeProgressReport,
        includePhotoReport,
        includeRevisionChanges,
        includeBolignorm,
        includeProductList,
        showBackgroundOnDrawings,
        showRoomsOnDrawings,
        showCircuitLabelsOnDrawings,
        showElNumbersOnDrawings,
        showTextNotesOnDrawings,
      };
      const res = await generateCompleteDocumentationPdf(project, opts);
      onNotify(res.message);
      onClose();
    } catch (err) {
      console.error('Complete PDF generation failed:', err);
      onNotify('Noe gikk galt ved generering av samlet PDF. Prøv igjen.');
    } finally {
      setGenerating(false);
    }
  };

  const sections: Array<{
    id: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    icon: React.ReactNode;
    title: string;
    desc: string;
    badge?: string;
    dimIfEmpty?: boolean;
  }> = [
    {
      id: 'cover',
      checked: includeCover,
      onChange: setIncludeCover,
      icon: <BookOpen className="w-4 h-4 text-blue-600" />,
      title: 'Forside',
      desc: 'Firmalogo, forsidebilde, prosjektdetaljer, kunde og aktiv revisjonsstatus.',
      badge: project.settings.coverImageDataUrl ? 'Med forsidebilde' : 'Standard',
    },
    {
      id: 'toc',
      checked: includeToc,
      onChange: setIncludeToc,
      icon: <ListChecks className="w-4 h-4 text-blue-600" />,
      title: 'Innholdsfortegnelse (egen side med lenker)',
      desc: 'Komplett innholdsoversikt etter forsiden med sidetall og klikkbare lenker til hvert kapittel og hver etasje.',
      badge: 'Klikkbar',
    },
    {
      id: 'floors',
      checked: includeFloorDrawings,
      onChange: setIncludeFloorDrawings,
      icon: <Layers className="w-4 h-4 text-indigo-600" />,
      title: 'Plantegninger per etasje (A4 liggende)',
      desc: 'Høyoppløselig tegning med vegger, rom, symboler, kabler og merking for valgte etasjer.',
      badge: `${selectedFloorIds.length}/${stats.floors} etasjer`,
    },
    {
      id: 'circuits',
      checked: includeCircuitSchedule,
      onChange: setIncludeCircuitSchedule,
      icon: <ListChecks className="w-4 h-4 text-indigo-600" />,
      title: 'Kursfortegnelse (Kursliste)',
      desc: 'Komplett oversikt over kurser med rombeskrivelser, utstyr og kontrollstatus.',
      badge: `${stats.circuits} kurser`,
    },
    {
      id: 'inspection',
      checked: includeInspectionProtocol,
      onChange: setIncludeInspectionProtocol,
      icon: <ShieldCheck className="w-4 h-4 text-emerald-600" />,
      title: 'Sluttkontroll-protokoll (Måleverdier)',
      desc: 'Kontinuitet (Ω), Ik2pmin, Ik3pmax, isolasjon (MΩ), JFB (ms) og signaturfelt.',
      badge: `${stats.totalPoints} punkter`,
    },
    {
      id: 'heating',
      checked: includeHeatingCables,
      onChange: setIncludeHeatingCables,
      icon: <Flame className="w-4 h-4 text-orange-600" />,
      title: 'Varmekabel-dokumentasjon',
      desc: 'Romareal, hinderareal, C/C-avstand, W/m², teoretisk resistans, bilder og leverandørsjekkliste.',
      badge: `${stats.heatingCables} stk`,
      dimIfEmpty: stats.heatingCables === 0,
    },
    {
      id: 'progress',
      checked: includeProgressReport,
      onChange: setIncludeProgressReport,
      icon: <ClipboardCheck className="w-4 h-4 text-sky-600" />,
      title: 'Fremdriftsrapport (Sjekklister)',
      desc: 'Fullføringsgrad per sjekklistepunkt (Skjultanlegg, Tilførsel, Sluttkontroll m.m.) og per etasje.',
      badge: `${project.settings.checklistSteps.length} steg`,
    },
    {
      id: 'photos',
      checked: includePhotoReport,
      onChange: setIncludePhotoReport,
      icon: <Camera className="w-4 h-4 text-cyan-600" />,
      title: 'Bilderapport med plasseringskart',
      desc: 'Alle bilder på punktene med automatisk byggskisse og rød nål for nøyaktig plassering.',
      badge: `${stats.photos} bilder`,
      dimIfEmpty: stats.photos === 0,
    },
    {
      id: 'revisions',
      checked: includeRevisionChanges,
      onChange: setIncludeRevisionChanges,
      icon: <GitCompare className="w-4 h-4 text-purple-600" />,
      title: 'Endrings- og revisjonsoversikt',
      desc: 'Revisjonshistorikk og automatisk sammenligning (tillegg/fradrag) mellom revisjoner.',
      badge: `${stats.revisions} rev.`,
    },
    {
      id: 'bolignorm',
      checked: includeBolignorm,
      onChange: setIncludeBolignorm,
      icon: <Plug className="w-4 h-4 text-amber-600" />,
      title: 'Bolignorm-kontroll (NEK 400-8-823)',
      desc: 'Automatisk kontroll av antall stikkontakt-uttak per romtype og areal.',
      badge: `${stats.rooms} rom`,
      dimIfEmpty: stats.rooms === 0,
    },
    {
      id: 'products',
      checked: includeProductList,
      onChange: setIncludeProductList,
      icon: <Package className="w-4 h-4 text-emerald-700" />,
      title: 'Utstyrs- og produktliste (El-nr & kabel)',
      desc: 'Samlet materielliste med varenummer (El-nr), antall, rom og estimert kabellengde.',
      badge: `${stats.totalPoints} pkt`,
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-slate-900 truncate">
                Samlet dokumentasjon (PDF)
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {project.settings.projectName} · {activeRevision.versionLabel} · Velg hvilke rapporter som skal med
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Document title + Cover image quick strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Dokumenttittel på forside
              </label>
              <input
                type="text"
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
                placeholder="f.eks. Sluttdokumentasjon – Elektroanlegg"
                className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[11px] text-slate-500">
                Prosjektdetaljer, logo og kunde hentes fra <strong>Prosjektinnstillinger</strong>.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Forsidebilde</div>
              <label className="block w-full h-16 rounded-lg border border-dashed border-slate-300 bg-white hover:border-blue-400 overflow-hidden cursor-pointer relative group">
                {project.settings.coverImageDataUrl ? (
                  <>
                    <img
                      src={project.settings.coverImageDataUrl}
                      alt="Forsidebilde"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute inset-0 bg-slate-900/50 opacity-0 group-hover:opacity-100 transition text-white text-[11px] font-semibold flex items-center justify-center">
                      Bytt bilde
                    </span>
                  </>
                ) : (
                  <span className="w-full h-full flex flex-col items-center justify-center text-[11px] text-slate-500 gap-0.5 px-2 text-center">
                    <ImageIcon className="w-4 h-4 text-slate-400" />
                    <span>Last opp bilde</span>
                  </span>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleQuickCoverUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Quick select all / none */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Velg innhold i samlet PDF ({selectedSectionCount} valgt)
            </span>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleSelectAll(true)}
                className="font-semibold text-blue-600 hover:underline"
              >
                Velg alle
              </button>
              <span className="text-slate-300">|</span>
              <button
                type="button"
                onClick={() => handleSelectAll(false)}
                className="font-semibold text-slate-500 hover:underline"
              >
                Fjern alle
              </button>
            </div>
          </div>

          {/* Section Checkboxes */}
          <div className="space-y-2">
            {sections.map((sec) => (
              <div
                key={sec.id}
                className={`rounded-xl border transition ${
                  sec.checked
                    ? 'bg-blue-50/40 border-blue-300'
                    : 'bg-white border-slate-200'
                }`}
              >
                <label className="flex items-start gap-3 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sec.checked}
                    onChange={(e) => sec.onChange(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-blue-600 shrink-0"
                  />
                  <div className="mt-0.5 shrink-0">{sec.icon}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {sec.title}
                      </span>
                      {sec.badge && (
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                            sec.dimIfEmpty
                              ? 'bg-slate-100 text-slate-500'
                              : 'bg-white border border-slate-200 text-slate-700'
                          }`}
                        >
                          {sec.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-snug mt-0.5">
                      {sec.desc}
                    </p>
                  </div>
                </label>

                {/* Floor selection & drawing layer toggles under Plantegninger */}
                {sec.id === 'floors' && includeFloorDrawings && (
                  <div className="px-4 pb-3 pt-1 border-t border-blue-200/70 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-600 mr-1">
                        Etasjer:
                      </span>
                      {sortedFloors.map((fl) => {
                        const checked = selectedFloorIds.includes(fl.id);
                        return (
                          <button
                            key={fl.id}
                            type="button"
                            onClick={() => handleToggleFloor(fl.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                              checked
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {fl.name} ({fl.symbols.length})
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-700 pt-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showBackgroundOnDrawings}
                          onChange={(e) => setShowBackgroundOnDrawings(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        Bakgrunnsunderlag
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showRoomsOnDrawings}
                          onChange={(e) => setShowRoomsOnDrawings(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        Romsoner
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showCircuitLabelsOnDrawings}
                          onChange={(e) => setShowCircuitLabelsOnDrawings(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        Kursmerking
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showElNumbersOnDrawings}
                          onChange={(e) => setShowElNumbersOnDrawings(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        El-nr
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showTextNotesOnDrawings}
                          onChange={(e) => setShowTextNotesOnDrawings(e.target.checked)}
                          className="rounded accent-blue-600"
                        />
                        Tekstnotater
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Faglig ansvarsfraskrivelse & sikkerhetskopi (vises kun her i menyen, ikke i selve PDF-utskriften) */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-[11px] text-slate-600 leading-relaxed">
            <strong className="text-slate-800">Faglig ansvar &amp; sikkerhetskopi:</strong>{' '}
            Installasjonsplan er et tegne- og dokumentasjonshjelpemiddel og erstatter ikke faglig
            prosjektering eller kontroll. Utførende virksomhet og ansvarlig installatør er selv
            ansvarlig for å verifisere tegninger, beregninger, sluttkontroll og samsvar med
            gjeldende lover, forskrifter (FEL / NEK 400) og leverandøranvisninger før overlevering.
            Alle data lagres lokalt – du er selv ansvarlig for sikkerhetskopi (backup) av egne
            prosjektfiler.
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Genereres direkte i nettleseren (fungerer helt offline).</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
            >
              Avbryt
            </button>
            <button
              type="button"
              disabled={generating || selectedSectionCount === 0}
              onClick={handleGenerate}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold shadow-sm flex items-center gap-2 disabled:opacity-40 transition"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Genererer PDF…
                </>
              ) : (
                <>
                  <FileDown className="w-4 h-4" />
                  Last ned samlet PDF ({selectedSectionCount})
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

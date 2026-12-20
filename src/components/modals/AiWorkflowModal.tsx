import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileCode2,
  FileImage,
  Lock,
  RotateCcw,
  Ruler,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  getActiveFloorFromRevision,
  useProjectStore,
} from '../../store/useProjectStore';
import {
  AiImportPreviewResult,
  AiTaskScope,
  buildAiFloorExchangePackage,
  buildAiFollowUpPrompt,
  buildCopyableAiPrompt,
  DEFAULT_AI_TASK_SCOPE,
  downloadAiExchangeJson,
  parseAndValidateAiFloorImport,
  renderAiReferenceGridPng,
  triggerFileDownload,
} from '../../utils/aiWorkflowUtils';

export type AiModalTab = 'export' | 'import';

interface AiWorkflowModalProps {
  open: boolean;
  initialTab?: AiModalTab;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const AiWorkflowModal: React.FC<AiWorkflowModalProps> = ({
  open,
  initialTab = 'export',
  onClose,
  onNotify,
}) => {
  const project = useProjectStore((s) => s.project);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const aiImportBackup = useProjectStore((s) => s.aiImportBackup);
  const updateSettings = useProjectStore((s) => s.updateSettings);
  const setActiveTool = useProjectStore((s) => s.setActiveTool);
  const applyAiFloorImport = useProjectStore((s) => s.applyAiFloorImport);
  const undoLastAiImport = useProjectStore((s) => s.undoLastAiImport);

  const [activeTab, setActiveTab] = useState<AiModalTab>(initialTab);
  const [taskScope, setTaskScope] = useState<AiTaskScope>({
    ...DEFAULT_AI_TASK_SCOPE,
  });
  const [downloadedPng, setDownloadedPng] = useState(false);
  const [downloadedJson, setDownloadedJson] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);

  // Import state
  const [rawImportText, setRawImportText] = useState('');
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [autoSnapAndClean, setAutoSnapAndClean] = useState(true);
  const [importMode, setImportMode] = useState<'active-draft' | 'new-revision'>(
    'new-revision'
  );
  const [lockBuildingOnImport, setLockBuildingOnImport] = useState(true);
  const [preview, setPreview] = useState<AiImportPreviewResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [copiedFollowUp, setCopiedFollowUp] = useState(false);
  const previewAnchorRef = useRef<HTMLDivElement | null>(null);

  const activeRevision = useMemo(
    () =>
      project.revisions.find((r) => r.id === project.activeRevisionId) ||
      project.revisions[project.revisions.length - 1],
    [project.revisions, project.activeRevisionId]
  );

  const activeFloor = useMemo(
    () => getActiveFloorFromRevision(activeRevision, project.activeFloorId),
    [activeRevision, project.activeFloorId]
  );

  const isRevisionApproved = activeRevision.status === 'approved';

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setDownloadedPng(false);
    setDownloadedJson(false);
    setCopiedPrompt(false);
    setParseError(null);
    setPreview(null);
    setImportMode(isRevisionApproved ? 'new-revision' : 'active-draft');
    // Smart default: if walls/rooms already exist and architecture is locked, uncheck drawArchitecture
    if (activeFloor.walls.length > 0 && viewSettings.lockArchitecture) {
      setTaskScope((prev) => ({ ...prev, drawArchitecture: false }));
    }
  }, [open, initialTab, isRevisionApproved, activeFloor.walls.length, viewSettings.lockArchitecture]);

  const exchangePackage = useMemo(
    () =>
      buildAiFloorExchangePackage({
        settings: project.settings,
        revision: activeRevision,
        floor: activeFloor,
        customSymbols: project.customSymbols,
        lockArchitecture: Boolean(viewSettings.lockArchitecture),
        scope: taskScope,
      }),
    [
      project.settings,
      activeRevision,
      activeFloor,
      project.customSymbols,
      viewSettings.lockArchitecture,
      taskScope,
    ]
  );

  if (!open) return null;

  const handleDownloadGridPng = async () => {
    setExportingImage(true);
    try {
      const { dataUrl, fileName } = await renderAiReferenceGridPng(
        activeFloor,
        project.customSymbols
      );
      triggerFileDownload(dataUrl, fileName);
      setDownloadedPng(true);
      onNotify(`Lastet ned koordinatbilde «${fileName}».`);
    } catch {
      onNotify('Kunne ikke generere koordinatbilde for denne etasjen.');
    } finally {
      setExportingImage(false);
    }
  };

  const handleDownloadJson = () => {
    const fileName = downloadAiExchangeJson(exchangePackage);
    setDownloadedJson(true);
    onNotify(`Lastet ned KI-oppdragsfil «${fileName}».`);
  };

  const handleCopyPrompt = async () => {
    const promptText = buildCopyableAiPrompt(exchangePackage);
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      onNotify(
        'Kopierte ferdig prompt til utklippstavlen! Lim den inn i din KI sammen med de to filene.'
      );
      window.setTimeout(() => setCopiedPrompt(false), 2600);
    } catch {
      onNotify('Kunne ikke kopiere automatisk – prøv igjen.');
    }
  };

  const runPreviewAnalysis = (text: string, autoClean: boolean, shouldScroll = true) => {
    setParseError(null);
    setCopiedFollowUp(false);
    if (!text.trim()) {
      setPreview(null);
      return;
    }
    try {
      const result = parseAndValidateAiFloorImport({
        rawText: text,
        currentFloor: activeFloor,
        customSymbols: project.customSymbols,
        checklistSteps: project.settings.checklistSteps,
        autoSnapAndClean: autoClean,
      });
      setPreview(result);
      setLockBuildingOnImport(result.lockArchitecture);
      if (shouldScroll) {
        window.setTimeout(() => {
          previewAnchorRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
        }, 40);
      }
    } catch (err) {
      setPreview(null);
      setParseError(
        err instanceof Error
          ? err.message
          : 'Kunne ikke lese KI-filen. Kontroller at svaret er gyldig JSON.'
      );
      if (shouldScroll) {
        window.setTimeout(() => {
          previewAnchorRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
        }, 40);
      }
    }
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setRawImportText(text);
      runPreviewAnalysis(text, autoSnapAndClean);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmImport = () => {
    if (!preview) return;
    const effectiveMode = isRevisionApproved ? 'new-revision' : importMode;
    const res = applyAiFloorImport(preview.mergedFloor, {
      mode: effectiveMode,
      lockArchitecture: lockBuildingOnImport,
      summary: preview.summaryText,
      changeDescription: `KI-forslag (${activeFloor.name})`,
    });
    if (res) {
      onNotify(
        res.createdNewRevision
          ? `Importerte KI-forslag til ny utkast-revisjon ${res.appliedRevisionLabel} (${preview.summaryText}). Du kan når som helst angre importen!`
          : `Importerte KI-forslag til ${res.appliedRevisionLabel} · ${activeFloor.name} (${preview.summaryText}). Bruk Ctrl+Z eller «Angre KI-import» hvis du vil tilbake.`
      );
      setRawImportText('');
      setImportFileName(null);
      setPreview(null);
      onClose();
    }
  };

  const handleRollbackAiImport = () => {
    const restored = undoLastAiImport();
    if (restored) {
      onNotify(
        `Angret siste KI-import! Tilbake til ${restored.restoredRevisionLabel} (${restored.floorName}).`
      );
      onClose();
    }
  };

  const hasBackground = Boolean(activeFloor.background?.dataUrl);
  const hasCalibratedScale = Boolean(activeFloor.background?.pixelsPerMeter);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-base text-slate-900 truncate">
                KI-assistent (Valgfri KI) – {activeFloor.name}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Eksporter koordinatbilde + oppdragsfil til din ønskede KI, og importer resultatet trygt tilbake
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

        {/* Mode Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/80 shrink-0">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition flex items-center gap-1.5 ${
                activeTab === 'export'
                  ? 'bg-white text-blue-700 border-blue-600'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              1. Eksporter til KI
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition flex items-center gap-1.5 ${
                activeTab === 'import'
                  ? 'bg-white text-blue-700 border-blue-600'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              2. Importer svar fra KI
            </button>
          </div>
          <span className="hidden sm:inline text-[11px] font-medium text-slate-500 pb-1">
            {activeRevision.versionLabel} · {activeFloor.name}
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Quick Rollback Banner if a recent AI import exists */}
          {aiImportBackup && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-amber-950 min-w-0">
                <div className="font-bold flex items-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  Siste KI-import kan angres ({aiImportBackup.targetRevisionLabel} ·{' '}
                  {aiImportBackup.floorName})
                </div>
                <p className="text-[11px] text-amber-900/85 mt-0.5 truncate">
                  Importert: {aiImportBackup.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRollbackAiImport}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shrink-0 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Angre siste KI-import
              </button>
            </div>
          )}

          {activeTab === 'export' ? (
            <>
              {!hasBackground ? (
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                  <strong>Tips:</strong> Det er ikke lastet opp noen PDF/bakgrunnstegning på{' '}
                  <strong>{activeFloor.name}</strong> enda. Du kan likevel eksportere eksisterende
                  vegger/rom for å be KI om stikk, lys og kursforslag – eller last opp PDF-en først
                  for at KI skal tegne vegger og innredning etter den.
                </div>
              ) : !hasCalibratedScale ? (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      Målestokk er ikke kalibrert ennå (bruker standard 80 px/m)
                    </div>
                    <p className="text-[11px] text-amber-900/85 mt-0.5 leading-snug">
                      Kalibrer gjerne én kjent vegg/dør med <strong>Skala (M)</strong> før eksport
                      til KI – ellers kan romareal (m²) og Bolignorm-krav bli dobbelt så store.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTool('scale');
                      onClose();
                      onNotify(
                        'Skala-verktøy aktivt: Dra en linje langs en kjent vegg eller dør og oppgi lengden i meter.'
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shrink-0 transition"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    Kalibrer skala (M)
                  </button>
                </div>
              ) : null}

              {/* Task Scope Checkboxes */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Hva skal KI-en hjelpe til med på {activeFloor.name}?
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(
                    [
                      {
                        key: 'drawArchitecture' as const,
                        title: 'Tegn bygning & lås rom',
                        desc: 'Vegger (riktig tykkelse), dører, vinduer, romsoner og automatisk låsing.',
                        fullWidth: false,
                      },
                      {
                        key: 'placeSocketsBolignorm' as const,
                        title: 'Stikk iht. Bolignorm & innredning',
                        desc: 'Riktig antall pr. rom (NEK 400), nok stikk over kjøkkenbenk, seng, sofa/TV.',
                        fullWidth: false,
                      },
                      {
                        key: 'placeLightingAndSwitches' as const,
                        title: 'Lys & brytere / dimmere',
                        desc: 'Taklamper og downlights etter innredning + brytere/dimmere ved dør.',
                        fullWidth: false,
                      },
                      {
                        key: 'placeHeatingAndSafety' as const,
                        title: 'Varme & brannvarsling (valgfritt)',
                        desc: 'Av som standard. Legger inn varmekabel, termostat, panelovn og brannvarsler.',
                        fullWidth: false,
                      },
                      {
                        key: 'suggestCircuitsAndCables' as const,
                        title: 'Kursforslag, kurspekere & kabling (valgfritt)',
                        desc: 'Realistisk kursinndeling, kurspeker ved første punkt pr. kurs, korteste logiske sløyfe (tyngste last først, ingen bryter → stikk/brannvarsler).',
                        fullWidth: true,
                      },
                    ] as const
                  ).map((item) => {
                    const checked = taskScope[item.key];
                    return (
                      <label
                        key={item.key}
                        className={`p-2.5 rounded-xl border cursor-pointer transition flex items-start gap-2.5 ${
                          item.fullWidth ? 'sm:col-span-2' : ''
                        } ${
                          checked
                            ? 'bg-blue-50/60 border-blue-300'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setTaskScope((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 w-4 h-4 rounded accent-blue-600 shrink-0"
                        />
                        <div className="text-xs">
                          <div className="font-bold text-slate-900">{item.title}</div>
                          <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                            {item.desc}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Project Secondary Prompt (persisted in project.settings.aiPrompt) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    Sekundærprompt i prosjektdata (valgfritt)
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Lagres i prosjektet og følger med KI-filen
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={project.settings.aiPrompt || ''}
                  onChange={(e) => updateSettings({ aiPrompt: e.target.value })}
                  placeholder="f.eks. Moderne enebolig, 200 mm yttervegger og 100 mm innervegger. Bruk downlights på bad, gang og kjøkken, taklampe over spisebord. Egen kurs til induksjon, stekeovn, oppvask og VVB. Minst 4 doble stikk over kjøkkenbenk."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* 3-Step Export Actions (2 files + Copy Prompt) */}
              <div className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200 space-y-2.5">
                <div className="text-xs font-bold text-slate-900">
                  Last opp begge filene i din ønskede KI (ChatGPT, Gemini, Claude, osv.) og lim inn prompten:
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={exportingImage}
                    onClick={handleDownloadGridPng}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                      downloadedPng
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-300 hover:bg-blue-50 hover:border-blue-300 text-slate-800'
                    }`}
                  >
                    {downloadedPng ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <FileImage className="w-4 h-4 text-blue-600 shrink-0" />
                    )}
                    <span>
                      {exportingImage
                        ? 'Lager koordinatbilde…'
                        : '1. Last ned bilde m/rutenett (.png)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition ${
                      downloadedJson
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-300 hover:bg-blue-50 hover:border-blue-300 text-slate-800'
                    }`}
                  >
                    {downloadedJson ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <FileCode2 className="w-4 h-4 text-blue-600 shrink-0" />
                    )}
                    <span>2. Last ned KI-prosjektfil (.json)</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition"
                >
                  {copiedPrompt ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Kopiert! Lim inn i chatten sammen med de to filene</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-4 h-4" />
                      <span>3. Kopier ferdig prompt (grunnprompt + prosjektprompt)</span>
                    </>
                  )}
                </button>

                <p className="text-[11px] text-slate-500 leading-snug">
                  Koordinatbildet inneholder eksakte aksetall (X:{' '}
                  {exchangePackage.coordinateSystem.bounds.minX}–
                  {exchangePackage.coordinateSystem.bounds.maxX} px, Y:{' '}
                  {exchangePackage.coordinateSystem.bounds.minY}–
                  {exchangePackage.coordinateSystem.bounds.maxY} px,{' '}
                  {exchangePackage.coordinateSystem.pixelsPerMeter} px/m) slik at KI-en treffer
                  riktige vegger og rom. Bakgrunns-PDF og bilder beholdes lokalt i Installasjonsplan.
                </p>
              </div>
            </>
          ) : (
            <>
              {/* Import File Dropzone + Paste Area */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Last opp JSON-fil fra KI eller lim inn KI-svaret direkte
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-bold text-blue-800 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{importFileName ? `Valgt: ${importFileName}` : 'Velg .json-fil'}</span>
                    <input
                      type="file"
                      accept=".json,application/json,text/plain"
                      onChange={handleImportFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <textarea
                  rows={6}
                  value={rawImportText}
                  onChange={(e) => {
                    setRawImportText(e.target.value);
                    setPreview(null);
                    setParseError(null);
                  }}
                  placeholder='Lim inn hele svaret fra ChatGPT / Gemini / Claude her (markdown ```json ... ``` og tekst rundt fjernes automatisk)...'
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSnapAndClean}
                      onChange={(e) => {
                        setAutoSnapAndClean(e.target.checked);
                        if (rawImportText.trim()) {
                          runPreviewAnalysis(rawImportText, e.target.checked);
                        }
                      }}
                      className="w-4 h-4 rounded accent-blue-600"
                    />
                    <span>
                      Automatisk opprydding (rett vegger, snap dører/symboler til vegg, koble rom)
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={!rawImportText.trim()}
                    onClick={() => runPreviewAnalysis(rawImportText, autoSnapAndClean, true)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold disabled:opacity-40 transition flex items-center gap-1.5 ${
                      preview
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {preview ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Analysert ({preview.stats.symbols} pkt) – oppdater</span>
                      </>
                    ) : (
                      <span>Analyser &amp; forhåndsvis</span>
                    )}
                  </button>
                </div>
              </div>

              <div ref={previewAnchorRef} />

              {/* Validation Error */}
              {parseError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Kunne ikke lese KI-svaret</div>
                    <p className="mt-0.5 leading-snug">{parseError}</p>
                  </div>
                </div>
              )}

              {/* Preview & Confirmation Card */}
              {preview && (
                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-300 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>KI-fil validert og klar for import til {activeFloor.name}</span>
                    </div>
                    {preview.bolignormSummary.totalChecked > 0 && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          preview.bolignormSummary.missingRooms === 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        Bolignorm: {preview.bolignormSummary.okRooms}/
                        {preview.bolignormSummary.totalChecked} rom OK
                      </span>
                    )}
                  </div>

                  {/* Stats grid */}
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center">
                    {[
                      { label: 'Vegger', val: preview.stats.walls },
                      { label: 'Dør/Vindu', val: preview.stats.openings },
                      { label: 'Rom', val: preview.stats.rooms },
                      { label: 'Symboler', val: preview.stats.symbols },
                      { label: 'Kabler', val: preview.stats.connections },
                      { label: 'Kurspeker', val: preview.stats.circuitPointers },
                    ].map((st) => (
                      <div
                        key={st.label}
                        className="rounded-lg bg-white border border-emerald-200 py-1.5 px-1"
                      >
                        <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                          {st.val}
                        </div>
                        <div className="text-[10px] text-slate-500">{st.label}</div>
                      </div>
                    ))}
                  </div>

                  {/* Auto-clean highlights */}
                  {(preview.stats.snappedSymbols > 0 ||
                    preview.stats.snappedOpenings > 0 ||
                    preview.stats.straightenedWalls > 0 ||
                    preview.stats.preservedExistingSymbols > 0) && (
                    <div className="text-[11px] text-emerald-900/90 bg-white/80 rounded-lg px-2.5 py-1.5 border border-emerald-200 flex flex-wrap gap-x-3 gap-y-0.5">
                      {preview.stats.straightenedWalls > 0 && (
                        <span>✓ Rettet {preview.stats.straightenedWalls} vegger</span>
                      )}
                      {preview.stats.snappedOpenings > 0 && (
                        <span>✓ Snappet {preview.stats.snappedOpenings} dør/vindu</span>
                      )}
                      {preview.stats.snappedSymbols > 0 && (
                        <span>✓ Snappet {preview.stats.snappedSymbols} symboler til vegg</span>
                      )}
                      {preview.stats.preservedExistingSymbols > 0 && (
                        <span>
                          ✓ Bevarte ID/målinger på {preview.stats.preservedExistingSymbols} eksisterende pkt
                        </span>
                      )}
                    </div>
                  )}

                  {/* AI Notes */}
                  {preview.aiNotes && (
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                        Merknader fra KI
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{preview.aiNotes}</p>
                    </div>
                  )}

                  {/* Warnings + 1-click follow-up correction prompt if AI skipped walls/rooms/circuits */}
                  {preview.warnings.length > 0 && (
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-2">
                      <div className="space-y-0.5">
                        {preview.warnings.slice(0, 5).map((w, idx) => (
                          <div key={idx}>• {w}</div>
                        ))}
                        {preview.warnings.length > 5 && (
                          <div>… og {preview.warnings.length - 5} til</div>
                        )}
                      </div>
                      {(preview.stats.walls === 0 ||
                        preview.stats.rooms === 0 ||
                        preview.stats.invalidSwitchConnections > 0 ||
                        preview.stats.clusteredPointers ||
                        preview.stats.unconnectedPointers > 0) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const followUp = buildAiFollowUpPrompt(
                              preview,
                              activeFloor.name
                            );
                            try {
                              await navigator.clipboard.writeText(followUp);
                              setCopiedFollowUp(true);
                              onNotify(
                                'Kopierte korrigeringsprompt! Lim den inn i samme KI-chat for å rette opp feilene.'
                              );
                              window.setTimeout(() => setCopiedFollowUp(false), 2600);
                            } catch {
                              onNotify('Kunne ikke kopiere automatisk.');
                            }
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm transition"
                        >
                          {copiedFollowUp ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Korrigeringsprompt kopiert! Lim inn i KI-chatten</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="w-3.5 h-3.5" />
                              <span>
                                Kopier korrigeringsprompt til KI (rett opp varslene over)
                              </span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Revision target & lock building choice */}
                  <div className="pt-2 border-t border-emerald-200 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Hvordan skal KI-forslaget legges inn?
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isRevisionApproved}
                        onClick={() => setImportMode('active-draft')}
                        className={`p-2 rounded-xl border text-left text-xs transition disabled:opacity-45 disabled:cursor-not-allowed ${
                          !isRevisionApproved && importMode === 'active-draft'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-bold">
                          Oppdater {activeRevision.versionLabel}
                        </div>
                        <div
                          className={`text-[10.5px] mt-0.5 ${
                            !isRevisionApproved && importMode === 'active-draft'
                              ? 'text-blue-100'
                              : 'text-slate-500'
                          }`}
                        >
                          {isRevisionApproved
                            ? 'Låst revisjon – bruk ny revisjon'
                            : 'Kan angres med 1 klikk eller Ctrl+Z'}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setImportMode('new-revision')}
                        className={`p-2 rounded-xl border text-left text-xs transition ${
                          isRevisionApproved || importMode === 'new-revision'
                            ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                            : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-bold">Opprett ny utkast-revisjon</div>
                        <div
                          className={`text-[10.5px] mt-0.5 ${
                            isRevisionApproved || importMode === 'new-revision'
                              ? 'text-blue-100'
                              : 'text-slate-500'
                          }`}
                        >
                          Beholder {activeRevision.versionLabel} urørt (klar for sammenligning)
                        </div>
                      </button>
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={lockBuildingOnImport}
                        onChange={(e) => setLockBuildingOnImport(e.target.checked)}
                        className="w-4 h-4 rounded accent-blue-600"
                      />
                      <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>
                        Lås bygning (vegger, dører, vinduer, rom) etter import – kan låses opp med «L»
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200/80 bg-slate-50/80 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500">
            Bakgrunns-PDF, logo, bilder og låste revisjoner berøres aldri.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
            >
              Lukk
            </button>
            {activeTab === 'import' && (
              <button
                type="button"
                disabled={!preview}
                onClick={handleConfirmImport}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-1.5 shadow-sm disabled:opacity-40 transition"
              >
                <Sparkles className="w-4 h-4" />
                Bruk i tegningen
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

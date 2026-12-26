import React, { useState } from 'react';
import {
  ArrowUpCircle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  Frame,
  Image as ImageIcon,
  Monitor,
  Moon,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { ThemeMode } from '../../types/project';
import { readSmallImageDataUrl } from '../../utils/pdfUtils';
import { compressPhotoFile } from '../../utils/photoReportUtils';
import {
  formatScaleLabel,
  PAPER_SIZE_ORDER,
  PAPER_SIZES_MM,
  resolvePrintSettings,
  STANDARD_SCALES,
} from '../../utils/printUtils';
import { APP_NAME, APP_RELEASE_DATE, APP_REPO_URL, APP_VERSION } from '../../version';
import appLogo from '../../assets/app-logo.png';
import {
  checkForAppUpdate,
  getCustomUpdateUrl,
  setCustomUpdateUrl,
  VersionCheckResult,
} from '../../utils/versionCheck';

interface ProjectSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onSaveProjectFile: () => void;
  onOpenProjectFile: () => void;
  onOpenProjectManager: () => void;
  updateResult: VersionCheckResult | null;
  onUpdateResultChange: (res: VersionCheckResult) => void;
  onNotify: (msg: string) => void;
}

export const ProjectSettingsModal: React.FC<ProjectSettingsModalProps> = ({
  open,
  onClose,
  onSaveProjectFile,
  onOpenProjectFile,
  onOpenProjectManager,
  updateResult,
  onUpdateResultChange,
  onNotify,
}) => {
  const settings = useProjectStore((s) => s.project.settings);
  const viewSettings = useProjectStore((s) => s.viewSettings);
  const updateSettings = useProjectStore((s) => s.updateSettings);
  const updatePrintSettings = useProjectStore((s) => s.updatePrintSettings);
  const updateViewSettings = useProjectStore((s) => s.updateViewSettings);
  const centerPrintFrameOnFloor = useProjectStore((s) => s.centerPrintFrameOnFloor);
  const addChecklistStep = useProjectStore((s) => s.addChecklistStep);
  const updateChecklistStep = useProjectStore((s) => s.updateChecklistStep);
  const deleteChecklistStep = useProjectStore((s) => s.deleteChecklistStep);
  const resetToBlankProject = useProjectStore((s) => s.resetToBlankProject);
  const loadDemoProject = useProjectStore((s) => s.loadDemoProject);

  const [newStepLabel, setNewStepLabel] = useState('');
  const [newStepColor, setNewStepColor] = useState('#0ea5e9');
  const [activeSection, setActiveSection] = useState<'info' | 'print' | 'checklist'>('info');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [customUpdateUrl, setCustomUpdateUrlState] = useState(() => getCustomUpdateUrl());
  const [showAdvancedUpdate, setShowAdvancedUpdate] = useState(() => Boolean(getCustomUpdateUrl()));

  const handleManualUpdateCheck = async () => {
    setCheckingUpdate(true);
    setCustomUpdateUrl(customUpdateUrl);
    try {
      const res = await checkForAppUpdate({ customUrl: customUpdateUrl });
      onUpdateResultChange(res);
      if (res.status === 'update-available') {
        onNotify(`Ny versjon v${res.latestVersion} er tilgjengelig!`);
      } else if (res.status === 'up-to-date') {
        onNotify(`${APP_NAME} v${APP_VERSION} er siste versjon.`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const printSettings = resolvePrintSettings(settings);

  if (!open) return null;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readSmallImageDataUrl(file);
      updateSettings({ companyLogoDataUrl: dataUrl });
      onNotify('Firmalogo oppdatert i tittelfeltet.');
    } catch {
      onNotify('Kunne ikke laste opp logo. Prøv PNG, JPG eller SVG.');
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhotoFile(file, 1400, 0.82);
      updateSettings({ coverImageDataUrl: dataUrl });
      onNotify('Forsidebilde lagret for samlet dokumentasjon (PDF).');
    } catch {
      onNotify('Kunne ikke laste opp forsidebilde. Prøv PNG eller JPG.');
    }
  };

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStepLabel.trim()) return;
    addChecklistStep(newStepLabel.trim(), newStepColor);
    setNewStepLabel('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              Prosjektinnstillinger
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 flex gap-2 bg-slate-50">
          <button
            type="button"
            onClick={() => setActiveSection('info')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition ${
              activeSection === 'info'
                ? 'bg-white text-blue-700 border-blue-600'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            Tittelfelt & Firmalogo
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('print')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition flex items-center gap-1.5 ${
              activeSection === 'print'
                ? 'bg-white text-blue-700 border-blue-600'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Utskrift & PDF ({printSettings.paperSize})
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('checklist')}
            className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-t-lg border-b-2 transition ${
              activeSection === 'checklist'
                ? 'bg-white text-blue-700 border-blue-600'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            Sjekklistepunkter ({settings.checklistSteps.length})
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeSection === 'info' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Firmanavn
                  </label>
                  <input
                    type="text"
                    value={settings.companyName}
                    onChange={(e) => updateSettings({ companyName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Prosjektnavn
                  </label>
                  <input
                    type="text"
                    value={settings.projectName}
                    onChange={(e) => updateSettings({ projectName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Prosjektnummer
                  </label>
                  <input
                    type="text"
                    value={settings.projectNumber}
                    onChange={(e) => updateSettings({ projectNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Tegnet av
                  </label>
                  <input
                    type="text"
                    value={settings.drawnBy}
                    onChange={(e) => updateSettings({ drawnBy: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Adresse
                  </label>
                  <input
                    type="text"
                    value={settings.address}
                    onChange={(e) => updateSettings({ address: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kunde / Oppdragsgiver
                  </label>
                  <input
                    type="text"
                    value={settings.customerName || ''}
                    onChange={(e) => updateSettings({ customerName: e.target.value })}
                    placeholder="f.eks. Kari & Per Hansen"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Company Logo & Cover Photo Uploads */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Firmalogo (tittelfelt &amp; forside)
                  </div>
                  <div className="w-full h-24 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden p-2">
                    {settings.companyLogoDataUrl ? (
                      <img
                        src={settings.companyLogoDataUrl}
                        alt="Firmalogo"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-slate-400 flex items-center gap-1">
                        <ImageIcon className="w-4 h-4" />
                        Ingen logo
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 text-center px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                      Last opp logo
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml,image/webp"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {settings.companyLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSettings({ companyLogoDataUrl: undefined })}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700"
                      >
                        Fjern
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Forsidebilde (til samlet PDF-rapport)
                  </div>
                  <div className="w-full h-24 rounded-lg bg-white border border-slate-200 flex items-center justify-center overflow-hidden">
                    {settings.coverImageDataUrl ? (
                      <img
                        src={settings.coverImageDataUrl}
                        alt="Forsidebilde"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-slate-400 flex items-center gap-1 px-2 text-center">
                        <ImageIcon className="w-4 h-4 shrink-0" />
                        F.eks. fasade- eller byggeplassbilde
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 text-center px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer transition">
                      Last opp forsidebilde
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleCoverUpload}
                        className="hidden"
                      />
                    </label>
                    {settings.coverImageDataUrl && (
                      <button
                        type="button"
                        onClick={() => updateSettings({ coverImageDataUrl: undefined })}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-700"
                      >
                        Fjern
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Secondary AI Prompt stored in project settings */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Sekundærprompt for KI-eksport (valgfritt)
                </label>
                <textarea
                  rows={3}
                  value={settings.aiPrompt || ''}
                  onChange={(e) => updateSettings({ aiPrompt: e.target.value })}
                  placeholder="f.eks. 200 mm yttervegger, 100 mm innervegger, downlights på bad og kjøkken, minst 4 doble stikk over kjøkkenbenk, egne kurser for komfyr/oppvask/VVB..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-[11px] text-slate-500">
                  Følger automatisk med når du eksporterer prosjektfilen til din egen KI-modell.
                </p>
              </div>

              {/* Save/Open Project File & Reset options */}
              <div className="pt-3 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Prosjektfil (.installasjonsplan.json) og lokal arbeidsmappe
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProjectManager();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-blue-300" />
                      Prosjektadministrator
                    </button>
                    <button
                      type="button"
                      onClick={onSaveProjectFile}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Lagre prosjektfil
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProjectFile();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                      Åpne prosjektfil
                    </button>
                  </div>
                </div>

                {/* App Version & Update Checker */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="space-y-2 pb-2.5 border-b border-slate-200/80">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">
                          Utseende (Mørk modus)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Følger enhetens innstilling som standard
                        </div>
                      </div>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5">
                        {(
                          [
                            { id: 'system', label: 'Følg enhet', Icon: Monitor },
                            { id: 'light', label: 'Lys', Icon: Sun },
                            { id: 'dark', label: 'Mørk', Icon: Moon },
                          ] as const
                        ).map(({ id, label, Icon }) => {
                          const active = (viewSettings.themeMode ?? 'system') === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => updateViewSettings({ themeMode: id as ThemeMode })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                                active
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <Icon className="w-3.5 h-3.5" />
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(viewSettings.darkCanvas)}
                          onChange={(e) =>
                            updateViewSettings({ darkCanvas: e.target.checked })
                          }
                          className="rounded accent-blue-600"
                        />
                        <span className="text-xs font-semibold text-slate-800">
                          Mørkt tegnebrett
                        </span>
                        <span className="text-[11px] text-slate-500">
                          (utskrift blir alltid vanlig svart-hvitt)
                        </span>
                      </label>
                      {viewSettings.darkCanvas && (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={viewSettings.invertBackgroundInDarkCanvas !== false}
                            onChange={(e) =>
                              updateViewSettings({
                                invertBackgroundInDarkCanvas: e.target.checked,
                              })
                            }
                            className="rounded accent-blue-600"
                          />
                          <span className="text-[11px] text-slate-600">
                            Inverter bakgrunns-PDF
                          </span>
                        </label>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-white keep-light-surface border border-slate-200/90 flex items-center justify-center shrink-0 shadow-xs p-1">
                        <img
                          src={appLogo}
                          alt={APP_NAME}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">
                          {APP_NAME} v{APP_VERSION}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Utgitt {APP_RELEASE_DATE} · © 2026 RetinalFog · Lisens: GNU AGPLv3
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Ingen datainnsamling – alt lagres lokalt ·{' '}
                          <a
                            href={`${APP_REPO_URL}/blob/main/PRIVACY.md`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 hover:text-blue-700 hover:underline font-medium"
                          >
                            Personvernerklæring
                          </a>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleManualUpdateCheck}
                      disabled={checkingUpdate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-slate-800 transition"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-blue-600 ${
                          checkingUpdate ? 'animate-spin' : ''
                        }`}
                      />
                      {checkingUpdate ? 'Sjekker…' : 'Se etter oppdatering'}
                    </button>
                  </div>

                  {updateResult?.status === 'update-available' && (
                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <ArrowUpCircle className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="font-bold">
                            Ny versjon tilgjengelig: v{updateResult.latestVersion}
                          </div>
                          {updateResult.notes && (
                            <div className="text-[11px] text-blue-900/85">
                              {updateResult.notes}
                            </div>
                          )}
                        </div>
                      </div>
                      {updateResult.canReloadToUpdate ? (
                        <button
                          type="button"
                          onClick={() => window.location.reload()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold shrink-0"
                        >
                          Oppdater nå
                        </button>
                      ) : (
                        updateResult.downloadUrl && (
                          <a
                            href={updateResult.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold shrink-0"
                          >
                            Last ned
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )
                      )}
                    </div>
                  )}

                  {updateResult?.status === 'up-to-date' && (
                    <div className="text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Du kjører nyeste versjon (v{updateResult.latestVersion || APP_VERSION}).
                    </div>
                  )}

                  {updateResult?.status === 'unreachable' && (
                    <div className="text-[11px] text-slate-500">
                      {updateResult.reason}
                    </div>
                  )}

                  <div className="pt-0.5">
                    {!showAdvancedUpdate ? (
                      <button
                        type="button"
                        onClick={() => setShowAdvancedUpdate(true)}
                        className="text-[11px] text-slate-400 hover:text-slate-600 underline underline-offset-2 transition"
                      >
                        Avansert: Egen oppdateringsserver (for egen/intern drift)
                      </button>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-slate-500">
                            Valgfri egen <code className="font-mono">version.json</code>-adresse (kun hvis appen driftes på egen server)
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAdvancedUpdate(false)}
                            className="text-[11px] text-slate-400 hover:text-slate-600"
                          >
                            Skjul
                          </button>
                        </div>
                        <input
                          type="url"
                          value={customUpdateUrl}
                          onChange={(e) => setCustomUpdateUrlState(e.target.value)}
                          onBlur={() => setCustomUpdateUrl(customUpdateUrl)}
                          placeholder="https://eksempel.no/installasjonsplan/version.json"
                          className="w-full px-2.5 py-1 text-[11px] rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-xs text-slate-500">
                    Autolagres lokalt i Prosjektbiblioteket (IndexedDB).
                  </span>
                  <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Vil du starte et helt nytt, tomt prosjekt? Nåværende tegning erstattes.'
                        )
                      ) {
                        resetToBlankProject();
                        onClose();
                        onNotify('Opprettet nytt tomt prosjekt.');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Nytt tomt prosjekt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Vil du laste inn eksempelprosjektet på nytt?'
                        )
                      ) {
                        loadDemoProject();
                        onClose();
                        onNotify('Eksempelprosjekt lastet inn.');
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Last eksempel
                  </button>
                  </div>
                </div>
              </div>
            </>
          ) : activeSection === 'print' ? (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Velg standard arkformat (A0–A4), retning og målestokk for PDF-eksport og
                tittelfelt. Målestokken beregnes i eksakt <strong>1:100</strong>-format ut fra
                meterne som er kalibrert i tegningen.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Arkstørrelse (A4 – A0)
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {PAPER_SIZE_ORDER.map((sz) => {
                    const active = printSettings.paperSize === sz;
                    const dim = PAPER_SIZES_MM[sz];
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => updatePrintSettings({ paperSize: sz })}
                        className={`py-2.5 px-1 rounded-xl border text-center transition ${
                          active
                            ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="text-sm font-bold">{sz}</div>
                        <div
                          className={`text-[10px] ${
                            active ? 'text-blue-100' : 'text-slate-400'
                          }`}
                        >
                          {dim.shortMm}×{dim.longMm}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Retning
                  </label>
                  <select
                    value={printSettings.orientation}
                    onChange={(e) =>
                      updatePrintSettings({
                        orientation: e.target.value as 'landscape' | 'portrait',
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="landscape">Liggende</option>
                    <option value="portrait">Stående</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Målestokk (1:N)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={
                        STANDARD_SCALES.includes(printSettings.scaleDenominator)
                          ? String(printSettings.scaleDenominator)
                          : 'custom'
                      }
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        if (Number.isFinite(v) && v > 0) {
                          updatePrintSettings({ scaleDenominator: v });
                        }
                      }}
                      className="flex-1 px-2.5 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white"
                    >
                      {STANDARD_SCALES.map((s) => (
                        <option key={s} value={s}>
                          {formatScaleLabel(s)}
                        </option>
                      ))}
                      {!STANDARD_SCALES.includes(printSettings.scaleDenominator) && (
                        <option value="custom">
                          {formatScaleLabel(printSettings.scaleDenominator)}
                        </option>
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Utskriftsmarg (mm)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={1}
                    value={printSettings.marginMm}
                    onChange={(e) =>
                      updatePrintSettings({
                        marginMm: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-blue-950">
                  <div className="font-bold flex items-center gap-1.5">
                    <Frame className="w-4 h-4 text-blue-600" />
                    Utskriftsramme på tegneflaten
                  </div>
                  <p className="text-blue-800/80 mt-0.5">
                    Viser nøyaktig hva som kommer med på {printSettings.paperSize}-arket i{' '}
                    {formatScaleLabel(printSettings.scaleDenominator)}. Kan dras fritt på tegningen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    updateViewSettings({ showPrintFrame: !viewSettings.showPrintFrame });
                    if (!viewSettings.showPrintFrame) {
                      centerPrintFrameOnFloor();
                      onClose();
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                >
                  {viewSettings.showPrintFrame ? 'Skjul utskriftsramme' : 'Vis på tegning'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-600">
                Tilpass sjekklistepunktene som gjelder for dette prosjektet. Endringer oppdaterer sjekklisten og fremdriftsmodus for alle elektropunkter.
              </p>

              <div className="space-y-2">
                {settings.checklistSteps.map((step, idx) => (
                  <div
                    key={step.id}
                    className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 bg-slate-50/70"
                  >
                    <span className="text-xs font-bold text-slate-400 w-5 text-center">
                      {idx + 1}.
                    </span>
                    <input
                      type="color"
                      value={step.color}
                      onChange={(e) =>
                        updateChecklistStep(step.id, { color: e.target.value })
                      }
                      className="w-8 h-8 rounded cursor-pointer border border-slate-300 bg-white p-0.5"
                      title="Velg farge"
                    />
                    <input
                      type="text"
                      value={step.label}
                      onChange={(e) =>
                        updateChecklistStep(step.id, { label: e.target.value })
                      }
                      className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      disabled={settings.checklistSteps.length <= 1}
                      onClick={() => deleteChecklistStep(step.id)}
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
                      title="Slett punkt"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <form
                onSubmit={handleAddStep}
                className="flex items-center gap-2 pt-2 border-t border-slate-200"
              >
                <input
                  type="color"
                  value={newStepColor}
                  onChange={(e) => setNewStepColor(e.target.value)}
                  className="w-9 h-9 rounded cursor-pointer border border-slate-300 bg-white p-0.5 shrink-0"
                />
                <input
                  type="text"
                  value={newStepLabel}
                  onChange={(e) => setNewStepLabel(e.target.value)}
                  placeholder="Nytt sjekklistepunkt (f.eks. Merking av kurser)"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Legg til
                </button>
              </form>
            </div>
          )}

          {/* Faglig ansvarsfraskrivelse & sikkerhetskopi (kun i meny – ikke med på utskrifter) */}
          <div className="mt-5 p-3 rounded-xl bg-slate-50 border border-slate-200/90 text-[11px] text-slate-600 leading-relaxed">
            <strong className="text-slate-800">Faglig ansvar &amp; sikkerhetskopi:</strong>{' '}
            Installasjonsplan er et tegne- og dokumentasjonshjelpemiddel og erstatter ikke faglig
            prosjektering eller kontroll. Utførende virksomhet og ansvarlig installatør er selv
            ansvarlig for å verifisere tegninger, beregninger (f.eks. varmekabel og uttakskrav),
            sluttkontroll og samsvar med gjeldende lover, forskrifter (FEL / NEK 400) og
            leverandøranvisninger. Alle data lagres kun lokalt – du er selv ansvarlig for å ta
            sikkerhetskopi (backup) av egne prosjektfiler, og rettighetshaver har ikke ansvar for
            tapte data.
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
          >
            Ferdig
          </button>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { AlertTriangle, Download, RefreshCw } from 'lucide-react';
import { useProjectStore } from '../store/useProjectStore';
import { serializeProjectEnvelope } from '../utils/projectFileFormat';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'En uventet feil oppstod i visningen.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[Installasjonsplan] Ufanget visningsfeil:', error, info);
  }

  private handleEmergencyBackup = () => {
    try {
      const project = useProjectStore.getState().project;
      const { json } = serializeProjectEnvelope(project);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      link.href = url;
      link.download = `installasjonsplan-nodkopi-${stamp}.installasjonsplan.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      console.error('Kunne ikke opprette nødkopi:', err);
      window.alert('Kunne ikke hente ut prosjektdata automatisk.');
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-slate-100 text-slate-900 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl shadow-xl p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-slate-900">
                Noe gikk galt i visningen
              </h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Installasjonsplan støtte på en uventet feil. Prosjektdataene dine er
                vanligvis trygt lagret lokalt – du kan laste ned en nødkopi før du
                laster inn appen på nytt.
              </p>
            </div>
          </div>

          {this.state.message && (
            <div className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-slate-600 break-words">
              {this.state.message}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleEmergencyBackup}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition"
            >
              <Download className="w-4 h-4 text-blue-600" />
              Last ned nødkopi (JSON)
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition"
            >
              <RefreshCw className="w-4 h-4" />
              Last inn på nytt
            </button>
          </div>
        </div>
      </div>
    );
  }
}

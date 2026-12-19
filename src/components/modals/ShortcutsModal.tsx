import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: {
  title: string;
  items: { keys: string[]; desc: string }[];
}[] = [
  {
    title: 'Verktøy',
    items: [
      { keys: ['V'], desc: 'Velg / flytt objekt' },
      { keys: ['A'], desc: 'Velg flere symboler (juster & fordel)' },
      { keys: ['Shift', 'Klikk/Dra'], desc: 'Legg til i flervalg / markeringsboks' },
      { keys: ['H'], desc: 'Panorer (Håndverktøy)' },
      { keys: ['W'], desc: 'Tegn vegg (dra, klikk-klikk eller pil + lengde + Enter)' },
      { keys: ['← ↑ ↓ →', '5', 'Enter'], desc: 'Strekke aktiv vegg eksakt antall meter i valgt retning' },
      { keys: ['D'], desc: 'Plasser dør (snapper til vegg)' },
      { keys: ['N'], desc: 'Plasser vindu (snapper til vegg)' },
      { keys: ['B'], desc: 'Tegn romsone (navn & beskrivelse)' },
      { keys: ['K'], desc: 'Kabling / forbindelse (skjult eller åpent)' },
      { keys: ['P'], desc: 'Kurspeker (tilførselspil)' },
      { keys: ['E'], desc: 'Etasjeføring (Før opp / Før ned)' },
      { keys: ['O'], desc: 'Sett referansepunkt ⊕ for etasje' },
      { keys: ['S'], desc: 'Revisjonssky (Δ)' },
      { keys: ['T'], desc: 'Tekst / notat på tegning' },
      { keys: ['U'], desc: 'Mål avstand mellom to punkter (m / mm)' },
      { keys: ['M'], desc: 'Kalibrer målestokk' },
      { keys: ['Esc'], desc: 'Avbryt tegning / tilbake til Velg' },
    ],
  },
  {
    title: 'Redigering på valgt objekt',
    items: [
      { keys: ['R'], desc: 'Roter 90° (45° på kurspeker)' },
      { keys: ['F'], desc: 'Snu 180° (motsatt side av vegg)' },
      { keys: ['Del', 'Backspace'], desc: 'Slett valgt objekt' },
      { keys: ['Ctrl', 'Z'], desc: 'Angre siste handling' },
      { keys: ['Ctrl', 'Y'], desc: 'Gjør om' },
      { keys: ['Ctrl', 'S'], desc: 'Lagre til lokal mappe / prosjektfil' },
      { keys: ['Ctrl', 'O'], desc: 'Åpne Prosjektadministrator' },
    ],
  },
  {
    title: 'Navigering & Visning',
    items: [
      { keys: ['Space', 'Dra'], desc: 'Panorer tegneflaten midlertidig' },
      { keys: ['Scroll'], desc: 'Zoom inn / ut mot musepeker' },
      { keys: ['+'], desc: 'Zoom inn' },
      { keys: ['-'], desc: 'Zoom ut' },
      { keys: ['0'], desc: 'Tilpass hele tegningen til skjerm' },
      { keys: ['G'], desc: 'Vis / skjul rutenett' },
      { keys: ['L'], desc: 'Lås / lås opp bygning (vegg, dør, vindu, rom)' },
      { keys: ['?'], desc: 'Åpne denne snarveioversikten' },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              Tastatursnarveier (PC)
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

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className={group.title === 'Verktøy' ? 'md:row-span-2' : ''}
            >
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                {group.title}
              </h3>
              <div className="space-y-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.desc}
                    className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-xs"
                  >
                    <span className="text-slate-700">{item.desc}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && (
                            <span className="text-[10px] text-slate-400">+</span>
                          )}
                          <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 shadow-sm font-mono text-[11px] font-bold text-slate-800">
                            {k}
                          </kbd>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <span>Tips: Hold musen over verktøyknappene for å se hurtigtast.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold"
          >
            Lukk
          </button>
        </div>
      </div>
    </div>
  );
};

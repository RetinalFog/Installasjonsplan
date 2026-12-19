import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { readSmallImageDataUrl } from '../../utils/pdfUtils';

interface CustomSymbolModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const CustomSymbolModal: React.FC<CustomSymbolModalProps> = ({
  open,
  onClose,
  onNotify,
}) => {
  const addCustomSymbol = useProjectStore((s) => s.addCustomSymbol);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Egne symboler');
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const url = await readSmallImageDataUrl(file);
      setDataUrl(url);
      if (!name) {
        setName(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch {
      setError('Kunne ikke lese bildefilen. Bruk SVG eller PNG.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !dataUrl) {
      setError('Last opp et symbol (SVG/PNG) og fyll inn navn.');
      return;
    }
    addCustomSymbol({
      name: name.trim(),
      category: category.trim() || 'Egne symboler',
      dataUrl,
    });
    onNotify(`La til eget symbol «${name.trim()}» – klart til plassering på tegningen.`);
    setName('');
    setCategory('Egne symboler');
    setDataUrl(null);
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <h2 className="font-bold text-base text-slate-900">
              Legg til eget symbol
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

        <div className="p-5 space-y-4 overflow-y-auto overscroll-contain">
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden p-2 shrink-0">
              {dataUrl ? (
                <img
                  src={dataUrl}
                  alt="Forhåndsvisning"
                  className="max-w-full max-h-full object-contain"
                />
              ) : (
                <Upload className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="flex-1">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-xs font-semibold text-blue-800 cursor-pointer transition">
                <Upload className="w-4 h-4" />
                Velg SVG eller PNG
                <input
                  type="file"
                  accept="image/svg+xml,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-slate-500 mt-1.5">
                Kvadratisk SVG eller transparent PNG gir best resultat på tegningen.
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Navn på symbol
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="f.eks. Elbillader 22kW"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Kategori
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="f.eks. Elbil / Solcelle / Egne symboler"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
          >
            Avbryt
          </button>
          <button
            type="submit"
            disabled={!dataUrl || !name.trim()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-40"
          >
            Lagre og bruk
          </button>
        </div>
      </form>
    </div>
  );
};

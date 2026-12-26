import { useEffect } from 'react';
import { Mountain, X } from 'lucide-react';
import { formatCoord } from '../lib/geo';
import type { Lang, POIProperties } from '../types/atlas';

interface PhotoLightboxProps {
  lang: Lang;
  poi: POIProperties | null;
  onClose: () => void;
}

export function PhotoLightbox({ lang, poi, onClose }: PhotoLightboxProps) {
  useEffect(() => {
    if (!poi) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [poi, onClose]);

  if (!poi || !poi.photo_url) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'fr' ? poi.name_fr : poi.name_en}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700/80 bg-[#090e1a] shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo"
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur transition hover:bg-black/85"
        >
          <X size={16} />
        </button>

        <div className="relative max-h-[65vh] w-full overflow-hidden bg-slate-950">
          <img
            src={poi.photo_url}
            alt={lang === 'fr' ? poi.name_fr : poi.name_en}
            referrerPolicy="no-referrer"
            className="max-h-[65vh] w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#090e1a] via-[#090e1a]/50 to-transparent p-4 pt-12">
            <div className="flex flex-wrap items-center gap-2 font-mono-data text-[10.5px]">
              <span className="rounded bg-amber-400 px-1.5 py-0.5 font-bold text-[#020617]">
                {poi.id}
              </span>
              <span className="rounded border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200">
                <Mountain size={10} className="mr-1 inline" />
                {poi.elevation_m} m DEM
              </span>
              <span className="text-slate-300">{poi.commune}</span>
            </div>
            <h3 className="mt-1.5 text-lg font-bold text-white">
              {lang === 'fr' ? poi.name_fr : poi.name_en}
            </h3>
          </div>
        </div>

        <div className="space-y-2 p-4">
          <p className="text-xs leading-relaxed text-slate-300">
            {lang === 'fr' ? poi.description_fr : poi.description_en}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 font-mono-data text-[10px] text-slate-400">
            <span>{formatCoord(poi.coordinates)} · EPSG:4326</span>
            <span>
              {poi.photo_credit} · {poi.photo_license}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

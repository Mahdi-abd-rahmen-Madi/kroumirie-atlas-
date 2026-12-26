import { useState } from 'react';
import { ChevronDown, ChevronUp, Images } from 'lucide-react';
import type { Lang, POIsCollection } from '../types/atlas';

interface LandmarkStripProps {
  lang: Lang;
  pois: POIsCollection;
  selectedPoiId: string | null;
  onSelectPoi: (id: string) => void;
  sidebarOpen: boolean;
}

export function LandmarkStrip({
  lang,
  pois,
  selectedPoiId,
  onSelectPoi,
  sidebarOpen,
}: LandmarkStripProps) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`landmark-strip-wrap ${sidebarOpen ? 'rail-open' : 'rail-closed'}`}
      aria-label={lang === 'fr' ? 'Galerie photo des sites' : 'Landmark photo strip'}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-700/80 bg-[#090e1a]/90 px-3 py-1.5 font-mono-data text-[10.5px] font-semibold text-slate-200 shadow-lg backdrop-blur-md transition hover:border-cyan-400/70 hover:text-cyan-200"
      >
        <Images size={13} className="text-amber-400" />
        <span>
          {lang === 'fr' ? `Photos (${pois.features.length})` : `Photos (${pois.features.length})`}
        </span>
        {open ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
      </button>

      {open && (
        <div className="dark-scroll mt-2 flex max-w-[calc(100vw-430px)] gap-2 overflow-x-auto rounded-xl border border-slate-700/70 bg-[#090e1a]/92 p-2 shadow-2xl backdrop-blur-xl">
          {pois.features.map((f) => {
            const p = f.properties;
            const active = selectedPoiId === p.id;
            const shortName = (lang === 'fr' ? p.name_fr : p.name_en).split('—')[0].trim();
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectPoi(p.id)}
                className={`group relative h-[68px] w-[108px] shrink-0 overflow-hidden rounded-lg border text-left transition ${
                  active
                    ? 'border-amber-400 ring-2 ring-amber-400/40'
                    : 'border-slate-700/80 hover:border-cyan-400/80'
                }`}
              >
                {p.photo_url ? (
                  <img
                    src={p.photo_url}
                    alt={shortName}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-110"
                  />
                ) : (
                  <div className="h-full w-full bg-slate-800" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                <div className="absolute left-1.5 top-1 rounded bg-black/65 px-1.5 py-0.5 font-mono-data text-[8.5px] font-bold text-amber-300 backdrop-blur-sm">
                  {p.elevation_m}m
                </div>
                <div className="absolute bottom-1 left-1.5 right-1.5 truncate text-[9.5px] font-semibold text-white">
                  {shortName}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { Mountain, Navigation, X } from 'lucide-react';
import { formatCoord } from '../lib/geo';
import { CATEGORY_META, CIRCUIT_COLORS_DARK, UI } from '../lib/i18n';
import type { Lang, POIProperties } from '../types/atlas';

interface PoiInspectorProps {
  lang: Lang;
  poi: POIProperties;
  onClose: () => void;
  onSetOrigin: (id: string) => void;
  onSetDest: (id: string) => void;
}

export function PoiInspector({
  lang,
  poi,
  onClose,
  onSetOrigin,
  onSetDest,
}: PoiInspectorProps) {
  const meta = CATEGORY_META[poi.category];
  const circuitColor = CIRCUIT_COLORS_DARK[poi.circuit_id] ?? '#10b981';

  return (
    <aside className="inspector-card" aria-label="POI Inspector">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 font-mono-data text-[10px]">
            <span
              className="rounded px-1.5 py-0.5 font-bold text-[#020617]"
              style={{ backgroundColor: meta.color }}
            >
              {poi.id}
            </span>
            <span
              className="rounded border px-1.5 py-0.5 font-semibold"
              style={{ borderColor: `${circuitColor}66`, color: circuitColor, backgroundColor: `${circuitColor}1a` }}
            >
              {poi.circuit_id}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Mountain size={11} className="text-emerald-400" />
              {poi.elevation_m} m
            </span>
          </div>
          <h3 className="mt-1.5 text-[13.5px] font-bold leading-snug text-slate-100">
            {lang === 'fr' ? poi.name_fr : poi.name_en}
          </h3>
          <p className="mt-0.5 font-mono-data text-[10px] text-slate-400">{poi.commune}</p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close inspector"
          className="rounded-md border border-slate-700/70 bg-slate-900/80 p-1 text-slate-400 transition hover:border-slate-500 hover:text-white"
        >
          <X size={13} />
        </button>
      </div>

      <span className={`inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.pillClass}`}>
        {meta.label[lang]}
      </span>

      <p className="text-[11.5px] leading-relaxed text-slate-300">
        {lang === 'fr' ? poi.description_fr : poi.description_en}
      </p>

      <div className="rounded-lg border border-slate-700/60 bg-slate-900/70 px-2.5 py-2 text-[10.5px] text-cyan-200/90">
        {lang === 'fr' ? poi.geology_note_fr : poi.geology_note_en}
      </div>

      <div className="font-mono-data text-[10px] text-slate-400">
        {formatCoord(poi.coordinates)} · EPSG:4326
      </div>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={() => onSetOrigin(poi.id)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-600/70 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-cyan-400/70 hover:text-cyan-300"
        >
          <Navigation size={11} />
          {UI.setAsOrigin[lang]}
        </button>
        <button
          type="button"
          onClick={() => onSetDest(poi.id)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-[11px] font-bold text-[#020617] transition hover:brightness-110"
        >
          {UI.setAsDest[lang]}
        </button>
      </div>
    </aside>
  );
}

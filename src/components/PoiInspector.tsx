import { Maximize2, Mountain, Navigation, Radio, X } from 'lucide-react';
import { formatCoord } from '../lib/geo';
import { CATEGORY_META, CIRCUIT_COLORS_DARK, UI } from '../lib/i18n';
import type { Lang, POIProperties } from '../types/atlas';

interface PoiInspectorProps {
  lang: Lang;
  poi: POIProperties;
  isochroneActive: boolean;
  onToggleIsochrones: (id: string) => void;
  onOpenLightbox: (poi: POIProperties) => void;
  onClose: () => void;
  onSetOrigin: (id: string) => void;
  onSetDest: (id: string) => void;
}

export function PoiInspector({
  lang,
  poi,
  isochroneActive,
  onToggleIsochrones,
  onOpenLightbox,
  onClose,
  onSetOrigin,
  onSetDest,
}: PoiInspectorProps) {
  const meta = CATEGORY_META[poi.category];
  const circuitColor = CIRCUIT_COLORS_DARK[poi.circuit_id] ?? '#10b981';

  return (
    <aside className="inspector-card !overflow-hidden !p-0" aria-label="POI Inspector">
      {/* Real verified landmark hero photo */}
      {poi.photo_url && (
        <div
          onClick={() => onOpenLightbox(poi)}
          className="group relative h-[142px] w-full cursor-pointer overflow-hidden bg-slate-950"
          title={lang === 'fr' ? 'Agrandir la photo' : 'Enlarge photo'}
        >
          <img
            src={poi.photo_url}
            alt={lang === 'fr' ? poi.name_fr : poi.name_en}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090e1a] via-[#090e1a]/20 to-black/35" />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            aria-label="Close inspector"
            className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur transition hover:bg-black/90"
          >
            <X size={13} />
          </button>

          <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 font-mono-data text-[9.5px]">
            <span
              className="rounded px-1.5 py-0.5 font-bold text-[#020617]"
              style={{ backgroundColor: meta.color }}
            >
              {poi.id}
            </span>
            <span className="rounded border border-white/20 bg-black/55 px-1.5 py-0.5 font-semibold text-white backdrop-blur">
              <Mountain size={10} className="mr-0.5 inline text-emerald-400" />
              {poi.elevation_m} m
            </span>
          </div>

          <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2">
            <span className="truncate font-mono-data text-[8.5px] text-slate-300/95">
              {poi.photo_credit}
            </span>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white transition group-hover:bg-black/85">
              <Maximize2 size={11} />
            </span>
          </div>
        </div>
      )}

      <div className="space-y-2.5 p-3">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono-data text-[10px]">
            <span
              className="rounded border px-1.5 py-0.5 font-semibold"
              style={{ borderColor: `${circuitColor}66`, color: circuitColor, backgroundColor: `${circuitColor}1a` }}
            >
              {poi.circuit_id}
            </span>
            <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[9.5px] font-semibold ${meta.pillClass}`}>
              {meta.label[lang]}
            </span>
          </div>
          <h3 className="mt-1.5 text-[13.5px] font-bold leading-snug text-slate-100">
            {lang === 'fr' ? poi.name_fr : poi.name_en}
          </h3>
          <p className="mt-0.5 font-mono-data text-[10px] text-slate-400">{poi.commune}</p>
        </div>

        <p className="text-[11px] leading-relaxed text-slate-300">
          {lang === 'fr' ? poi.description_fr : poi.description_en}
        </p>

        <div className="rounded-lg border border-slate-700/60 bg-slate-900/70 px-2.5 py-1.5 text-[10px] text-cyan-200/90">
          {lang === 'fr' ? poi.geology_note_fr : poi.geology_note_en}
        </div>

        <div className="font-mono-data text-[9.5px] text-slate-400">
          {formatCoord(poi.coordinates)} · EPSG:4326
        </div>

        <button
          type="button"
          onClick={() => onToggleIsochrones(poi.id)}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono-data text-[10.5px] font-semibold transition ${
            isochroneActive
              ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
              : 'border-slate-700 bg-slate-900/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-200'
          }`}
        >
          <Radio size={12} />
          {isochroneActive
            ? lang === 'fr'
              ? 'Masquer isochrones 30/60/90m'
              : 'Hide 30/60/90m isochrones'
            : lang === 'fr'
              ? 'Isochrones 30 / 60 / 90 min'
              : '30 / 60 / 90 min isochrones'}
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSetOrigin(poi.id)}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-600/70 bg-slate-900/80 px-2 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-cyan-400/70 hover:text-cyan-300"
          >
            <Navigation size={11} />
            {UI.setAsOrigin[lang]}
          </button>
          <button
            type="button"
            onClick={() => onSetDest(poi.id)}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-400 px-2 py-1.5 text-[11px] font-bold text-[#020617] transition hover:brightness-110"
          >
            {UI.setAsDest[lang]}
          </button>
        </div>
      </div>
    </aside>
  );
}

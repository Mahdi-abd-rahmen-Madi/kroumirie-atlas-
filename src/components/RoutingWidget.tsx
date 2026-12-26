import {
  AlertTriangle,
  ArrowLeftRight,
  Car,
  Compass,
  Download,
  Footprints,
  Navigation,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import { downloadJsonFile, formatDuration } from '../lib/geo';
import { ROUTE_MODE_LABELS, UI } from '../lib/i18n';
import type { ComputedRoute, Lang, POIsCollection, RouteMode, ScrubPoint } from '../types/atlas';
import { ElevationChart } from './ElevationChart';

interface RoutingWidgetProps {
  lang: Lang;
  pois: POIsCollection;
  originId: string;
  viaId: string;
  destinationId: string;
  mode: RouteMode;
  useLiveOSRM: boolean;
  isComputing: boolean;
  route: ComputedRoute | null;
  isFlying: boolean;
  onStartFly: () => void;
  onStopFly: () => void;
  onHoverElevation: (pt: ScrubPoint | null) => void;
  onChangeOrigin: (id: string) => void;
  onChangeVia: (id: string) => void;
  onChangeDestination: (id: string) => void;
  onChangeMode: (m: RouteMode) => void;
  onChangeUseLiveOSRM: (v: boolean) => void;
  onSwap: () => void;
  onClear: () => void;
}

const MODES: { id: RouteMode; icon: typeof Car }[] = [
  { id: 'driving', icon: Car },
  { id: 'scenic', icon: Compass },
  { id: 'trekking', icon: Footprints },
];

export function RoutingWidget({
  lang,
  pois,
  originId,
  viaId,
  destinationId,
  mode,
  useLiveOSRM,
  isComputing,
  route,
  isFlying,
  onStartFly,
  onStopFly,
  onHoverElevation,
  onChangeOrigin,
  onChangeVia,
  onChangeDestination,
  onChangeMode,
  onChangeUseLiveOSRM,
  onSwap,
  onClear,
}: RoutingWidgetProps) {
  const poiList = pois.features.map((f) => f.properties);
  const poiLabel = (id: string) => {
    const p = poiList.find((x) => x.id === id);
    if (!p) return id;
    return (lang === 'fr' ? p.name_fr : p.name_en).split('—')[0].trim();
  };

  const handleExport = () => {
    if (!route) return;
    downloadJsonFile(`kroumirie_route_${route.origin_id}_${route.destination_id}.geojson`, {
      type: 'FeatureCollection',
      name: 'kroumirie_computed_route',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'LineString', coordinates: route.coordinates },
          properties: {
            origin_id: route.origin_id,
            via_id: route.via_id ?? null,
            destination_id: route.destination_id,
            mode: route.mode,
            engine: route.engine,
            distance_km: route.distance_km,
            duration_min: route.duration_min,
            elevation_gain_m: route.elevation_gain_m,
            poi_path: route.poi_path,
            crs: 'EPSG:4326',
          },
        },
      ],
    });
  };

  const sameEndpoints = originId === destinationId && !viaId;

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-700/60 bg-slate-950/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
            <Navigation size={13} className="text-amber-400" />
            {UI.routerTitle[lang]}
          </h4>
          <p className="mt-0.5 text-[10px] text-slate-400">{UI.routerSubtitle[lang]}</p>
        </div>

        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-700/80 bg-slate-900/90 px-2.5 py-0.5 font-mono-data text-[9.5px] font-semibold text-slate-300">
          <input
            type="checkbox"
            checked={useLiveOSRM}
            onChange={(e) => onChangeUseLiveOSRM(e.target.checked)}
            className="h-3 w-3 accent-amber-400"
          />
          {UI.osrmLive[lang]}
        </label>
      </div>

      {/* Mode segmented control */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
        {MODES.map(({ id, icon: Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChangeMode(id)}
              className={`flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition ${
                active ? 'bg-amber-400 text-[#020617]' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Icon size={12} />
              <span>{ROUTE_MODE_LABELS[id][lang]}</span>
            </button>
          );
        })}
      </div>

      {/* Accessible selects */}
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_auto] items-end gap-1.5">
          <div>
            <label htmlFor="route-origin" className="mb-1 block font-mono-data text-[9.5px] uppercase tracking-wider text-slate-400">
              {UI.origin[lang]}
            </label>
            <select
              id="route-origin"
              name="origin"
              value={originId}
              onChange={(e) => onChangeOrigin(e.target.value)}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-[11.5px] text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {poiList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {poiLabel(p.id)}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={onSwap}
            title={UI.swap[lang]}
            aria-label={UI.swap[lang]}
            className="flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-400 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <ArrowLeftRight size={13} />
          </button>
        </div>

        <div className="space-y-2">
          <div>
            <label htmlFor="route-via" className="mb-1 block font-mono-data text-[9.5px] uppercase tracking-wider text-slate-400">
              {UI.via[lang]}
            </label>
            <select
              id="route-via"
              name="via"
              value={viaId}
              onChange={(e) => onChangeVia(e.target.value)}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="">{UI.noVia[lang]}</option>
              {poiList
                .filter((p) => p.id !== originId && p.id !== destinationId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id} — {poiLabel(p.id)}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="route-destination" className="mb-1 block font-mono-data text-[9.5px] uppercase tracking-wider text-slate-400">
              {UI.destination[lang]}
            </label>
            <select
              id="route-destination"
              name="destination"
              value={destinationId}
              onChange={(e) => onChangeDestination(e.target.value)}
              className="w-full rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              {poiList.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {poiLabel(p.id)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {sameEndpoints && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
          {UI.samePointsError[lang]}
        </div>
      )}

      {isComputing && (
        <div className="rounded-lg bg-slate-900/80 px-2.5 py-1.5 font-mono-data text-[10.5px] text-cyan-300">
          {lang === 'fr' ? 'Calcul en cours…' : 'Computing route…'}
        </div>
      )}

      {route && !isComputing && (
        <div className="space-y-2.5 border-t border-slate-800 pt-2.5">
          {route.fallback_used && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2 py-1.5 text-[10.5px] text-amber-200">
              <AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-400" />
              <span>{UI.osrmFallbackNotice[lang]}</span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-center">
              <div className="font-mono-data text-xs font-bold text-slate-100">
                {route.distance_km.toFixed(1)} km
              </div>
              <div className="text-[9.5px] text-slate-400">Distance</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-center">
              <div className="font-mono-data text-xs font-bold text-amber-400">
                {formatDuration(route.duration_min)}
              </div>
              <div className="text-[9.5px] text-slate-400">{lang === 'fr' ? 'Durée' : 'Est. time'}</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-1.5 text-center">
              <div className="font-mono-data text-xs font-bold text-emerald-400">
                +{route.elevation_gain_m} m
              </div>
              <div className="text-[9.5px] text-slate-400">{UI.elevationShort[lang]}</div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/90 p-2">
            <div className="mb-1 flex items-center justify-between font-mono-data text-[9px] uppercase tracking-wider text-slate-400">
              <span>{UI.elevationProfile[lang]}</span>
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-300">
                {route.engine === 'osrm_live' ? 'OSRM LIVE' : 'DIJKSTRA'}
              </span>
            </div>
            <ElevationChart
              profile={route.elevation_profile}
              coords={route.coordinates}
              accentColor="#fbbf24"
              height={84}
              onHoverPoint={onHoverElevation}
            />
            <div className="mt-1 text-center font-mono-data text-[8.5px] text-slate-500">
              {lang === 'fr' ? 'Survolez la courbe pour placer le repère 3D' : 'Hover profile to scrub 3D map beacon'}
            </div>
          </div>

          <div>
            <div className="mb-1 font-mono-data text-[9.5px] uppercase tracking-wider text-slate-400">
              {UI.stages[lang]} ({route.segments.length})
            </div>
            <ol className="dark-scroll max-h-28 space-y-1 overflow-y-auto pr-1 text-[10.5px]">
              {route.segments.map((seg) => (
                <li
                  key={seg.edge_id}
                  className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-900/75 px-2 py-1"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-200">{seg.road_name}</div>
                    <div className="font-mono-data text-[9.5px] text-slate-500">
                      {seg.edge_id} · {seg.from_id}→{seg.to_id}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono-data text-[9.5px] text-slate-300">
                    <div className="font-semibold text-amber-300">{seg.distance_km} km</div>
                    <div className="text-slate-500">{formatDuration(seg.duration_min)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={isFlying ? onStopFly : onStartFly}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                isFlying
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-amber-400 text-[#020617] hover:brightness-110'
              }`}
            >
              {isFlying ? <Square size={11} /> : <Play size={11} />}
              {isFlying
                ? lang === 'fr'
                  ? 'Stop'
                  : 'Stop'
                : lang === 'fr'
                  ? 'Survol 3D'
                  : 'Fly 3D'}
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-400 px-2.5 py-1.5 text-[11px] font-bold text-[#020617] transition hover:brightness-110"
            >
              <Download size={12} />
              GeoJSON
            </button>
            <button
              type="button"
              onClick={onClear}
              aria-label={UI.clearRoute[lang]}
              title={UI.clearRoute[lang]}
              className="flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-slate-300 transition hover:border-rose-500/60 hover:text-rose-300"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

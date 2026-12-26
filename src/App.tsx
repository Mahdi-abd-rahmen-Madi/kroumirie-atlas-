import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  Compass,
  Cpu,
  Download,
  Layers,
  LocateFixed,
  Mountain,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Radio,
  Route as RouteIcon,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { ChapterDeliverables } from './components/ChapterDeliverables';
import { ChapterQA } from './components/ChapterQA';
import { ElevationChart } from './components/ElevationChart';
import {
  KroumirieMap,
  type FlyThroughTarget,
  type MapCameraCommand,
} from './components/KroumirieMap';
import { LandmarkStrip } from './components/LandmarkStrip';
import { PhotoLightbox } from './components/PhotoLightbox';
import { PoiInspector } from './components/PoiInspector';
import { RoutingWidget } from './components/RoutingWidget';
import { STORY_CHAPTERS, StoryTour } from './components/StoryTour';
import { downloadJsonFile, formatDuration } from './lib/geo';
import { CIRCUIT_COLORS_DARK, UI } from './lib/i18n';
import { computeIsochrones } from './lib/isochrone';
import { computeRouteWithOptionalOSRM } from './lib/router';
import type {
  AtlasData,
  BasemapKey,
  CircuitsCollection,
  ComputedRoute,
  FlyThroughProgress,
  Lang,
  LayerVisibility,
  MetadataDoc,
  POIProperties,
  POIsCollection,
  RouteMode,
  RoutingNetworkCollection,
  ScrubPoint,
  TerrainSettings,
  ValidationReport,
  WorkspaceMode,
} from './types/atlas';

const INITIAL_VISIBILITY: LayerVisibility = {
  circuits: true,
  routingNetwork: true,
  categories: {
    géosite: true,
    patrimoine_culturel: true,
    paysage: true,
    service: true,
  },
};

export default function App() {
  const [lang, setLang] = useState<Lang>('fr');
  const [data, setData] = useState<AtlasData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [storyActive, setStoryActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return new URLSearchParams(window.location.search).get('explore') !== '1';
  });
  const [storyChapter, setStoryChapter] = useState<number>(0);

  // Explore workspace state
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('routing');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [basemap, setBasemap] = useState<BasemapKey>('dark');
  const [terrain, setTerrain] = useState<TerrainSettings>({
    terrain3D: true,
    hillshade: true,
    exaggeration: 2.0,
  });
  const [visibility, setVisibility] = useState<LayerVisibility>(INITIAL_VISIBILITY);

  const [selectedCircuitId, setSelectedCircuitId] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);
  const [lightboxPoi, setLightboxPoi] = useState<POIProperties | null>(null);

  // Isochrones state (center POI ID, or null when hidden)
  const [isochroneCenterId, setIsochroneCenterId] = useState<string | null>(null);

  // Interactive scrub beacon & animated 3D route fly-through
  const [scrubPoint, setScrubPoint] = useState<ScrubPoint | null>(null);
  const [flyTarget, setFlyTarget] = useState<FlyThroughTarget | null>(null);
  const [flyProgress, setFlyProgress] = useState<FlyThroughProgress | null>(null);
  const [flyPaused, setFlyPaused] = useState(false);
  const [flySpeed, setFlySpeed] = useState(1);

  // Routing state
  const [originId, setOriginId] = useState('POI-001');
  const [viaId, setViaId] = useState('');
  const [destinationId, setDestinationId] = useState('POI-007');
  const [routeMode, setRouteMode] = useState<RouteMode>('driving');
  const [useLiveOSRM, setUseLiveOSRM] = useState(false);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [computedRoute, setComputedRoute] = useState<ComputedRoute | null>(null);
  const [routeEnabled, setRouteEnabled] = useState(false);

  const [cameraCommand, setCameraCommand] = useState<MapCameraCommand>({
    kind: 'story',
    camera: STORY_CHAPTERS[0].camera,
    nonce: 0,
  });

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      try {
        const [circuits, pois, network, metadata, validation] = await Promise.all([
          fetch('./data/circuits.geojson').then((r) => {
            if (!r.ok) throw new Error('circuits.geojson');
            return r.json() as Promise<CircuitsCollection>;
          }),
          fetch('./data/pois.geojson').then((r) => {
            if (!r.ok) throw new Error('pois.geojson');
            return r.json() as Promise<POIsCollection>;
          }),
          fetch('./data/routing_network.geojson').then((r) => {
            if (!r.ok) throw new Error('routing_network.geojson');
            return r.json() as Promise<RoutingNetworkCollection>;
          }),
          fetch('./data/metadata.json').then((r) => {
            if (!r.ok) throw new Error('metadata.json');
            return r.json() as Promise<MetadataDoc>;
          }),
          fetch('./data/validation_report.json').then((r) => {
            if (!r.ok) throw new Error('validation_report.json');
            return r.json() as Promise<ValidationReport>;
          }),
        ]);
        if (!cancelled) setData({ circuits, pois, network, metadata, validation });
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Load error');
      }
    }
    loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  // Memoized client-side driving isochrones (30 / 60 / 90 min)
  const isochrones = useMemo(() => {
    if (!data || !isochroneCenterId) return null;
    return computeIsochrones(data.pois, data.network, isochroneCenterId, [30, 60, 90]);
  }, [data, isochroneCenterId]);

  // Choreograph 3D camera, circuit focus, isochrones, and live routes during StoryMap
  useEffect(() => {
    if (!storyActive || !data) return;
    const ch = STORY_CHAPTERS[storyChapter] ?? STORY_CHAPTERS[0];
    setFlyTarget(null);
    setScrubPoint(null);
    setSelectedPoiId(null);
    setSelectedCircuitId(ch.focusCircuitId);
    setIsochroneCenterId(ch.isochroneCenterId ?? null);
    setVisibility((prev) => ({
      ...prev,
      circuits: true,
      routingNetwork: ch.showNetwork,
    }));

    if (ch.routeSpec) {
      setOriginId(ch.routeSpec.originId);
      setViaId('');
      setDestinationId(ch.routeSpec.destinationId);
      setRouteMode(ch.routeSpec.mode);
      setRouteEnabled(true);
    } else {
      setRouteEnabled(false);
      setComputedRoute(null);
    }

    setCameraCommand((prev) => ({
      kind: 'story',
      camera: ch.camera,
      nonce: prev.nonce + 1,
    }));
  }, [storyActive, storyChapter, data]);

  // Compute route whenever routing state updates
  useEffect(() => {
    if (!data || !routeEnabled) return;
    let cancelled = false;
    setIsComputingRoute(true);
    computeRouteWithOptionalOSRM(
      data.pois,
      data.network,
      originId,
      destinationId,
      routeMode,
      useLiveOSRM,
      viaId || undefined,
    )
      .then((res) => {
        if (cancelled) return;
        setComputedRoute(res);
        if (res && !storyActive) {
          setCameraCommand((prev) => ({ kind: 'route', nonce: prev.nonce + 1 }));
        }
      })
      .finally(() => {
        if (!cancelled) setIsComputingRoute(false);
      });

    return () => {
      cancelled = true;
    };
  }, [data, routeEnabled, originId, viaId, destinationId, routeMode, useLiveOSRM, storyActive]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (lightboxPoi) {
        if (e.key === 'Escape') setLightboxPoi(null);
        return;
      }
      if (e.key === 'Escape' && flyTarget) {
        setFlyTarget(null);
        return;
      }
      if (storyActive) {
        if (e.key === 'ArrowRight') {
          setStoryChapter((i) => (i + 1) % STORY_CHAPTERS.length);
          return;
        }
        if (e.key === 'ArrowLeft') {
          setStoryChapter((i) => (i - 1 + STORY_CHAPTERS.length) % STORY_CHAPTERS.length);
          return;
        }
        if (e.key === 'Escape') {
          setStoryActive(false);
          return;
        }
      }
      if (e.key === '1') {
        setStoryActive(false);
        setWorkspaceMode('routing');
        setSidebarOpen(true);
      } else if (e.key === '2') {
        setStoryActive(false);
        setWorkspaceMode('qa');
        setSidebarOpen(true);
      } else if (e.key === 'Escape') {
        setSelectedPoiId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [storyActive, lightboxPoi, flyTarget]);

  const handleSelectPoi = useCallback(
    (id: string) => {
      if (storyActive) setStoryActive(false);
      setFlyTarget(null);
      setSelectedPoiId(id);
      setCameraCommand((prev) => ({ kind: 'poi', id, nonce: prev.nonce + 1 }));
    },
    [storyActive],
  );

  const handleFocusCircuit = useCallback((id: string) => {
    setFlyTarget(null);
    setSelectedCircuitId((prev) => (prev === id ? null : id));
    setCameraCommand((prev) => ({ kind: 'circuit', id, nonce: prev.nonce + 1 }));
  }, []);

  const handleStartRouteFly = useCallback(() => {
    if (!computedRoute) return;
    setSelectedPoiId(null);
    setFlyPaused(false);
    setFlyTarget({
      coords: computedRoute.coordinates,
      profile: computedRoute.elevation_profile,
      totalKm: computedRoute.distance_km,
      label: `${computedRoute.origin_id} → ${computedRoute.destination_id}`,
    });
  }, [computedRoute]);

  const handleStartCircuitFly = useCallback(
    (circuitId: string) => {
      if (!data) return;
      const feat = data.circuits.features.find((f) => f.properties.id === circuitId);
      if (!feat) return;
      setSelectedCircuitId(circuitId);
      setSelectedPoiId(null);
      setFlyPaused(false);
      setFlyTarget({
        coords: feat.geometry.coordinates,
        profile: feat.properties.elevation_profile,
        totalKm: feat.properties.distance_km,
        label: feat.properties.id,
      });
    },
    [data],
  );

  const handleStopFly = useCallback(() => {
    setFlyPaused(false);
    setFlyTarget(null);
  }, []);

  const handleResetView = useCallback(() => {
    setFlyTarget(null);
    setScrubPoint(null);
    setSelectedCircuitId(null);
    setSelectedPoiId(null);
    setCameraCommand((prev) => ({ kind: 'bbox', nonce: prev.nonce + 1 }));
  }, []);

  const handleToggleIsochrones = useCallback((poiId: string) => {
    setIsochroneCenterId((prev) => (prev === poiId ? null : poiId));
  }, []);

  const handleExportAll = useCallback(() => {
    if (!data) return;
    downloadJsonFile('kroumirie_circuits.geojson', data.circuits);
  }, [data]);

  const selectedPoi =
    selectedPoiId && data
      ? data.pois.features.find((f) => f.properties.id === selectedPoiId)?.properties ?? null
      : null;

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#050811] p-6 text-center text-slate-200">
        <div className="max-w-md rounded-2xl border border-rose-500/40 bg-slate-900/90 p-6">
          <h1 className="text-lg font-bold text-white">Kroumirie Atlas</h1>
          <p className="mt-2 text-sm text-rose-300">{UI.loadError[lang]}</p>
          <p className="mt-1 font-mono-data text-xs text-slate-500">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#050811] p-6 text-center text-slate-200">
        <div className="space-y-3">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-emerald-400" />
          <p className="font-mono-data text-xs text-slate-400">{UI.loading[lang]}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <KroumirieMap
        lang={lang}
        data={data}
        basemap={basemap}
        terrain={terrain}
        visibility={visibility}
        isochrones={isochrones}
        selectedCircuitId={selectedCircuitId}
        selectedPoiId={selectedPoiId}
        onSelectPoi={handleSelectPoi}
        computedRoute={computedRoute}
        scrubPoint={scrubPoint}
        flyTarget={flyTarget}
        flyPaused={flyPaused}
        flySpeed={flySpeed}
        onFlyProgress={setFlyProgress}
        onFlyStop={handleStopFly}
        cameraCommand={cameraCommand}
        sidebarOpen={!storyActive && sidebarOpen}
      />

      {/* Slim Floating Top Command Bar */}
      <header className="topbar">
        <div className="brand">
          {!storyActive && (
            <button
              type="button"
              className="rail-toggle-btn"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            >
              {sidebarOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
            </button>
          )}
          <div className="brand-dot" />
          <div className="min-w-0">
            <div className="brand-name">Kroumirie Atlas</div>
            <div className="brand-sub">{UI.subtitle[lang]}</div>
          </div>
        </div>

        {!storyActive && (
          <nav className="mode-switch" aria-label="Workspace mode">
            <button
              type="button"
              className={`mode-btn ${workspaceMode === 'routing' ? 'active' : ''}`}
              onClick={() => {
                setWorkspaceMode('routing');
                setSidebarOpen(true);
              }}
            >
              <RouteIcon size={13} />
              <span>{UI.modeRouting[lang]}</span>
            </button>
            <button
              type="button"
              className={`mode-btn ${workspaceMode === 'qa' ? 'active-qa' : ''}`}
              onClick={() => {
                setWorkspaceMode('qa');
                setSidebarOpen(true);
              }}
            >
              <ShieldCheck size={13} />
              <span>{UI.modeQa[lang]}</span>
            </button>
          </nav>
        )}

        <div className="topbar-right">
          <div className="telemetry-pill" title="Go Spatial QA Status">
            <Cpu size={13} className="text-cyan-400" />
            <span>3D DEM · Go QA</span>
            <span className="latency-val">
              {data.validation.passed_checks}/{data.validation.total_checks} {data.validation.status}
            </span>
          </div>

          <button
            type="button"
            className="lang-toggle"
            onClick={() => setLang((l) => (l === 'fr' ? 'en' : 'fr'))}
            aria-label="Toggle language"
          >
            <span className={`lang-chip ${lang === 'fr' ? 'active' : ''}`}>FR</span>
            <span className={`lang-chip ${lang === 'en' ? 'active' : ''}`}>EN</span>
          </button>

          {storyActive ? (
            <button
              type="button"
              className="export-btn"
              onClick={() => setStoryActive(false)}
            >
              <Compass size={13} />
              <span>{UI.exploreLive[lang]}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="story-replay-btn"
                onClick={() => {
                  setStoryChapter(0);
                  setStoryActive(true);
                }}
              >
                <BookOpen size={13} />
                <span>{UI.storyReplay[lang]}</span>
              </button>
              <button type="button" className="export-btn" onClick={handleExportAll}>
                <Download size={13} />
                <span>{UI.exportBtn[lang]}</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Floating Cinema Drone 3D Fly-Through Telemetry HUD */}
      {flyProgress && (
        <div className="fly-hud-pill">
          <button
            type="button"
            onClick={() => setFlyPaused((p) => !p)}
            aria-label={flyPaused ? 'Resume fly-through' : 'Pause fly-through'}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-[#020617] transition hover:brightness-110"
          >
            {flyPaused ? <Play size={11} /> : <span className="h-2.5 w-2.5 flex gap-0.5"><span className="h-2.5 w-1 bg-[#020617]" /><span className="h-2.5 w-1 bg-[#020617]" /></span>}
          </button>
          <span className="font-mono-data text-[11px] font-bold text-amber-300">{flyProgress.label}</span>
          <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-800 sm:block">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all duration-100"
              style={{ width: `${flyProgress.pct}%` }}
            />
          </div>
          <span className="font-mono-data text-[10.5px]">{flyProgress.km} / {flyProgress.totalKm} km</span>
          <span className="font-mono-data text-[10.5px] text-emerald-400">{flyProgress.elevM} m</span>
          <div className="flex items-center rounded-full border border-slate-700 bg-slate-900 p-0.5 font-mono-data text-[9px]">
            {[0.5, 1, 2].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => setFlySpeed(spd)}
                className={`rounded-full px-1.5 py-0.5 font-bold transition ${
                  flySpeed === spd ? 'bg-cyan-400 text-[#020617]' : 'text-slate-400 hover:text-white'
                }`}
              >
                {spd}×
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleStopFly}
            className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 px-2.5 py-0.5 font-mono-data text-[10px] font-bold text-white hover:bg-rose-400"
          >
            <Square size={9} />
            Stop
          </button>
        </div>
      )}

      {/* Guided 6-Chapter StoryMap Overlay with Real Photos */}
      {storyActive && (
        <StoryTour
          lang={lang}
          pois={data.pois}
          chapterIndex={storyChapter}
          onChangeChapter={setStoryChapter}
          onExitStory={() => setStoryActive(false)}
          onOpenLightbox={setLightboxPoi}
        />
      )}

      {/* Explore Mode: Collapsible Floating Left Rail */}
      {!storyActive && (
        <aside className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`}>
          {workspaceMode === 'routing' ? (
            <>
              {/* Basemap, 3D Terrain, Hillshade & Isochrones */}
              <div className="panel-section">
                <div className="section-title flex items-center gap-1.5">
                  <Layers size={12} className="text-cyan-400" />
                  {UI.basemapTitle[lang]} · 3D DEM
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
                  {(
                    [
                      { id: 'dark', label: UI.basemapDark[lang] },
                      { id: 'topo', label: UI.basemapTopo[lang] },
                      { id: 'satellite', label: UI.basemapSatellite[lang] },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setBasemap(item.id)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                        basemap === item.id
                          ? 'bg-cyan-400 text-[#020617]'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10.5px]">
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-slate-300">
                    <input
                      type="checkbox"
                      checked={terrain.terrain3D}
                      onChange={(e) => setTerrain({ ...terrain, terrain3D: e.target.checked })}
                      className="h-3 w-3 accent-emerald-400"
                    />
                    {lang === 'fr' ? 'Relief 3D' : '3D Terrain'}
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-slate-300">
                    <input
                      type="checkbox"
                      checked={terrain.hillshade}
                      onChange={(e) => setTerrain({ ...terrain, hillshade: e.target.checked })}
                      className="h-3 w-3 accent-sky-400"
                    />
                    Hillshade
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-slate-300">
                    <input
                      type="checkbox"
                      checked={visibility.circuits}
                      onChange={(e) => setVisibility({ ...visibility, circuits: e.target.checked })}
                      className="h-3 w-3 accent-emerald-400"
                    />
                    Circuits (3)
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-slate-300">
                    <input
                      type="checkbox"
                      checked={visibility.routingNetwork}
                      onChange={(e) =>
                        setVisibility({ ...visibility, routingNetwork: e.target.checked })
                      }
                      className="h-3 w-3 accent-cyan-400"
                    />
                    OSM (14)
                  </label>
                  <button
                    type="button"
                    onClick={() => handleToggleIsochrones(selectedPoiId ?? 'POI-004')}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono-data text-[10px] font-semibold transition ${
                      isochroneCenterId
                        ? 'border-violet-400/70 bg-violet-500/20 text-violet-200'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-cyan-400/70'
                    }`}
                  >
                    <Radio size={11} />
                    Isochrones
                  </button>
                </div>

                {terrain.terrain3D && (
                  <div className="pt-1">
                    <div className="mb-0.5 flex items-center justify-between font-mono-data text-[9.5px] text-slate-400">
                      <label htmlFor="terrain-exag">
                        {lang === 'fr' ? 'Exagération du relief' : 'Terrain exaggeration'}
                      </label>
                      <span className="font-semibold text-emerald-300">
                        {terrain.exaggeration.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      id="terrain-exag"
                      name="terrainExaggeration"
                      type="range"
                      min="1"
                      max="3"
                      step="0.2"
                      value={terrain.exaggeration}
                      onChange={(e) =>
                        setTerrain({ ...terrain, exaggeration: Number(e.target.value) })
                      }
                      className="w-full accent-emerald-400"
                    />
                  </div>
                )}
              </div>

              {/* Embedded Dijkstra / OSRM Routing Widget */}
              <div className="panel-section">
                <RoutingWidget
                  lang={lang}
                  pois={data.pois}
                  originId={originId}
                  viaId={viaId}
                  destinationId={destinationId}
                  mode={routeMode}
                  useLiveOSRM={useLiveOSRM}
                  isComputing={isComputingRoute}
                  route={computedRoute}
                  isFlying={Boolean(flyTarget)}
                  onStartFly={handleStartRouteFly}
                  onStopFly={handleStopFly}
                  onHoverElevation={setScrubPoint}
                  onChangeOrigin={(id) => {
                    setOriginId(id);
                    setRouteEnabled(true);
                  }}
                  onChangeVia={(id) => {
                    setViaId(id);
                    setRouteEnabled(true);
                  }}
                  onChangeDestination={(id) => {
                    setDestinationId(id);
                    setRouteEnabled(true);
                  }}
                  onChangeMode={(m) => {
                    setRouteMode(m);
                    setRouteEnabled(true);
                  }}
                  onChangeUseLiveOSRM={(v) => {
                    setUseLiveOSRM(v);
                    setRouteEnabled(true);
                  }}
                  onSwap={() => {
                    setOriginId(destinationId);
                    setDestinationId(originId);
                    setRouteEnabled(true);
                  }}
                  onClear={() => {
                    setFlyTarget(null);
                    setScrubPoint(null);
                    setRouteEnabled(false);
                    setComputedRoute(null);
                    setViaId('');
                  }}
                />
              </div>

              {/* 3 Official OSM Circuits with Interactive Elevation Scrubbing & 3D Fly */}
              <div className="space-y-2">
                <div className="section-title">{UI.circuitsSection[lang]}</div>
                {data.circuits.features.map((feat) => {
                  const c = feat.properties;
                  const neon = CIRCUIT_COLORS_DARK[c.id] ?? '#10b981';
                  const active = selectedCircuitId === c.id;
                  return (
                    <div
                      key={c.id}
                      onClick={() => handleFocusCircuit(c.id)}
                      className={`cursor-pointer rounded-xl border p-2.5 transition ${
                        active
                          ? 'border-cyan-400/70 bg-slate-900/95'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: neon }} />
                          <span className="shrink-0 whitespace-nowrap font-mono-data text-[11px] font-bold text-slate-100">
                            {c.id}
                          </span>
                          <span className="truncate text-[11.5px] font-semibold text-slate-200">
                            {lang === 'fr' ? c.name_fr : c.name_en}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleStartCircuitFly(c.id);
                          }}
                          title={lang === 'fr' ? 'Survol 3D du circuit' : '3D Fly-Through'}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-data text-[9px] font-semibold text-amber-300 transition hover:border-amber-400"
                        >
                          <Play size={8} />
                          3D
                        </button>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3 font-mono-data text-[10px] text-slate-400">
                        <span>{c.distance_km} km</span>
                        <span className="inline-flex items-center gap-0.5 text-emerald-400">
                          <Mountain size={10} />+{c.elevation_gain_m} m
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Clock size={10} />{c.duration_hours} h
                        </span>
                      </div>
                      <div
                        className="mt-1.5 rounded-md bg-slate-950/80 px-1 pt-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ElevationChart
                          profile={c.elevation_profile}
                          coords={feat.geometry.coordinates}
                          accentColor={neon}
                          height={60}
                          onHoverPoint={setScrubPoint}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="panel-section">
                <div className="section-title">01 · {lang === 'fr' ? 'Contrôle Topologique Go' : 'Go Topological QA'}</div>
                <ChapterQA lang={lang} report={data.validation} />
              </div>
              <div className="space-y-2">
                <div className="section-title">02 · {lang === 'fr' ? 'Livrables & Schéma' : 'Deliverables & Schema'}</div>
                <ChapterDeliverables lang={lang} data={data} />
              </div>
            </>
          )}
        </aside>
      )}

      {/* Top-Right Floating POI Inspector with Real Photo */}
      {!storyActive && selectedPoi ? (
        <PoiInspector
          lang={lang}
          poi={selectedPoi}
          isochroneActive={isochroneCenterId === selectedPoi.id}
          onToggleIsochrones={handleToggleIsochrones}
          onOpenLightbox={setLightboxPoi}
          onClose={() => setSelectedPoiId(null)}
          onSetOrigin={(id) => {
            setOriginId(id);
            setRouteEnabled(true);
            setWorkspaceMode('routing');
            setSidebarOpen(true);
          }}
          onSetDest={(id) => {
            setDestinationId(id);
            setRouteEnabled(true);
            setWorkspaceMode('routing');
            setSidebarOpen(true);
          }}
        />
      ) : (
        !storyActive && <div className="hint-pill">{UI.hintClickPoi[lang]}</div>
      )}

      {/* Toggleable Real Landmark Photo Filmstrip (Explore mode) */}
      {!storyActive && (
        <LandmarkStrip
          lang={lang}
          pois={data.pois}
          selectedPoiId={selectedPoiId}
          onSelectPoi={handleSelectPoi}
          sidebarOpen={sidebarOpen}
        />
      )}

      {/* Bottom Floating Legend, Isochrone Key & Reset Bar */}
      {!storyActive && (
        <div className={`map-legend ${sidebarOpen ? '' : 'rail-closed'}`}>
          {isochroneCenterId ? (
            <>
              <span className="font-mono-data text-[10px] font-bold text-slate-200">
                {isochroneCenterId}:
              </span>
              <span className="inline-flex items-center gap-1 font-mono-data text-[10px]">
                <span className="legend-dot" style={{ backgroundColor: '#10b981' }} />30m
              </span>
              <span className="inline-flex items-center gap-1 font-mono-data text-[10px]">
                <span className="legend-dot" style={{ backgroundColor: '#22d3ee' }} />60m
              </span>
              <span className="inline-flex items-center gap-1 font-mono-data text-[10px]">
                <span className="legend-dot" style={{ backgroundColor: '#a78bfa' }} />90m
              </span>
            </>
          ) : computedRoute ? (
            <>
              <span className="legend-dot" style={{ backgroundColor: '#fbbf24' }} />
              <span className="font-semibold text-amber-300">{UI.activeRoute[lang]}</span>
              <span className="font-mono-data text-slate-100">{computedRoute.distance_km.toFixed(1)} km</span>
              <span className="font-mono-data text-slate-400">{formatDuration(computedRoute.duration_min)}</span>
              <span className="font-mono-data text-emerald-400">+{computedRoute.elevation_gain_m} m</span>
            </>
          ) : (
            data.circuits.features.map((f) => {
              const id = f.properties.id;
              return (
                <span key={id} className="inline-flex items-center gap-1.5 font-mono-data text-[10.5px]">
                  <span className="legend-dot" style={{ backgroundColor: CIRCUIT_COLORS_DARK[id] ?? '#10b981' }} />
                  {id}
                </span>
              );
            })
          )}
          <span className="h-3 w-px bg-slate-700" />
          <span className="font-mono-data text-[10px] text-slate-400">EPSG:4326</span>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-0.5 text-[10px] font-semibold text-slate-200 transition hover:border-cyan-400 hover:text-cyan-300"
          >
            <LocateFixed size={11} />
            {UI.resetView[lang]}
          </button>
        </div>
      )}

      {/* Fullscreen Wikimedia Commons Photo Lightbox */}
      <PhotoLightbox
        lang={lang}
        poi={lightboxPoi}
        onClose={() => setLightboxPoi(null)}
      />
    </div>
  );
}

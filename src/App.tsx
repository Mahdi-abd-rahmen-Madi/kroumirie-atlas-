import { useCallback, useEffect, useState } from 'react';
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
  Route as RouteIcon,
  ShieldCheck,
} from 'lucide-react';
import { ChapterDeliverables } from './components/ChapterDeliverables';
import { ChapterQA } from './components/ChapterQA';
import { ElevationChart } from './components/ElevationChart';
import { KroumirieMap, type MapCameraCommand } from './components/KroumirieMap';
import { PoiInspector } from './components/PoiInspector';
import { RoutingWidget } from './components/RoutingWidget';
import { STORY_CHAPTERS, StoryTour } from './components/StoryTour';
import { downloadJsonFile, formatDuration } from './lib/geo';
import { CIRCUIT_COLORS_DARK, UI } from './lib/i18n';
import { computeRouteWithOptionalOSRM } from './lib/router';
import type {
  AtlasData,
  BasemapKey,
  CircuitsCollection,
  ComputedRoute,
  Lang,
  LayerVisibility,
  MetadataDoc,
  POIsCollection,
  RouteMode,
  RoutingNetworkCollection,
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

  // Story-first entry (exact OptiGrid / Sentinel NYC behavior)
  const [storyActive, setStoryActive] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return new URLSearchParams(window.location.search).get('explore') !== '1';
  });
  const [storyChapter, setStoryChapter] = useState<number>(0);

  // Explore workspace state
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('routing');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [basemap, setBasemap] = useState<BasemapKey>('dark');
  const [visibility, setVisibility] = useState<LayerVisibility>(INITIAL_VISIBILITY);

  const [selectedCircuitId, setSelectedCircuitId] = useState<string | null>(null);
  const [selectedPoiId, setSelectedPoiId] = useState<string | null>(null);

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

  // Sync <html lang> when language toggles
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Load all 5 generated deliverables from ./data/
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

  // Choreograph 3D camera, circuit focus, and live Dijkstra routes during StoryMap
  useEffect(() => {
    if (!storyActive || !data) return;
    const ch = STORY_CHAPTERS[storyChapter] ?? STORY_CHAPTERS[0];
    setSelectedPoiId(null);
    setSelectedCircuitId(ch.focusCircuitId);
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

  // Keyboard shortcuts matching OptiGrid & Sentinel NYC
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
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
  }, [storyActive]);

  const handleSelectPoi = useCallback(
    (id: string) => {
      if (storyActive) setStoryActive(false);
      setSelectedPoiId(id);
      setCameraCommand((prev) => ({ kind: 'poi', id, nonce: prev.nonce + 1 }));
    },
    [storyActive],
  );

  const handleFocusCircuit = useCallback((id: string) => {
    setSelectedCircuitId((prev) => (prev === id ? null : id));
    setCameraCommand((prev) => ({ kind: 'circuit', id, nonce: prev.nonce + 1 }));
  }, []);

  const handleResetView = useCallback(() => {
    setSelectedCircuitId(null);
    setSelectedPoiId(null);
    setCameraCommand((prev) => ({ kind: 'bbox', nonce: prev.nonce + 1 }));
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
        visibility={visibility}
        selectedCircuitId={selectedCircuitId}
        selectedPoiId={selectedPoiId}
        onSelectPoi={handleSelectPoi}
        computedRoute={computedRoute}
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
              title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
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
            <span>Go + OSM</span>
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

      {/* Guided 6-Chapter StoryMap Overlay */}
      {storyActive && (
        <StoryTour
          lang={lang}
          chapterIndex={storyChapter}
          onChangeChapter={setStoryChapter}
          onExitStory={() => setStoryActive(false)}
        />
      )}

      {/* Explore Mode: Collapsible Floating Left Rail */}
      {!storyActive && (
        <aside className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`}>
          {workspaceMode === 'routing' ? (
            <>
              {/* Basemap & Layer Controls */}
              <div className="panel-section">
                <div className="section-title flex items-center gap-1.5">
                  <Layers size={12} className="text-cyan-400" />
                  {UI.basemapTitle[lang]}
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
                <div className="flex flex-wrap gap-2 pt-0.5 text-[11px]">
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/70 px-2 py-1 text-slate-300">
                    <input
                      type="checkbox"
                      checked={visibility.circuits}
                      onChange={(e) => setVisibility({ ...visibility, circuits: e.target.checked })}
                      className="h-3 w-3 accent-emerald-400"
                    />
                    {UI.layerCircuits[lang]}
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
                    {UI.layerNetwork[lang]}
                  </label>
                </div>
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
                    setRouteEnabled(false);
                    setComputedRoute(null);
                    setViaId('');
                  }}
                />
              </div>

              {/* 3 Official OSM Circuits */}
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
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: neon }} />
                          <span className="shrink-0 whitespace-nowrap font-mono-data text-[11px] font-bold text-slate-100">
                            {c.id}
                          </span>
                          <span className="truncate text-[11.5px] font-semibold text-slate-200">
                            {lang === 'fr' ? c.name_fr : c.name_en}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono-data text-[10px] text-cyan-300">
                          {UI.focusCircuit[lang]}
                        </span>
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
                      <div className="mt-1.5 rounded-md bg-slate-950/80 px-1 pt-1">
                        <ElevationChart profile={c.elevation_profile} accentColor={neon} height={58} />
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

      {/* Top-Right Floating POI Inspector (or subtle hint pill) */}
      {!storyActive && selectedPoi ? (
        <PoiInspector
          lang={lang}
          poi={selectedPoi}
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

      {/* Bottom Floating Legend & Reset Bar (Explore mode) */}
      {!storyActive && (
        <div className={`map-legend ${sidebarOpen ? '' : 'rail-closed'}`}>
          {computedRoute ? (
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
    </div>
  );
}

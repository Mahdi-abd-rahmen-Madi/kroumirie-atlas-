import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Database,
  Footprints,
  Maximize2,
  Mountain,
  Navigation,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Lang, POIProperties, POIsCollection, RouteMode, StoryCamera } from '../types/atlas';

export interface StoryChapter {
  id: string;
  eyebrow: Record<Lang, string>;
  title: Record<Lang, string>;
  body: Record<Lang, string>;
  accent: string;
  camera: StoryCamera;
  focusCircuitId: string | null;
  showNetwork: boolean;
  heroPoiId: string;
  isochroneCenterId?: string | null;
  routeSpec?: {
    originId: string;
    destinationId: string;
    mode: RouteMode;
  } | null;
  highlightLabel: Record<Lang, string>;
  highlightValue: Record<Lang, string>;
  stack: string[];
}

const AUTO_ADVANCE_MS = 7500;

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'open-data-overview',
    eyebrow: {
      fr: '01 · DONNÉES OUVERTES & RELIEF 3D',
      en: '01 · REAL OPEN DATA & 3D RELIEF',
    },
    title: {
      fr: 'Cartographier le Nord-Ouest Tunisien en relief 3D & Hillshade',
      en: 'Mapping Northwestern Tunisia With Real 3D Terrain & Hillshade',
    },
    body: {
      fr: 'Kroumirie Atlas assemble 10 sites naturels, géologiques et UNESCO de Tabarka à l’Ichkeul sur le vrai réseau OpenStreetMap (OSRM) et le relief 3D Copernicus / Terrarium DEM (7 m à 715 m).',
      en: 'Kroumirie Atlas unifies 10 natural, geological, and UNESCO landmarks from Tabarka to Lake Ichkeul — powered by real OpenStreetMap roads (OSRM) and live 3D Terrarium DEM hillshade (7 m to 715 m).',
    },
    accent: '#10b981',
    camera: { center: [8.96, 36.82], zoom: 8.65, pitch: 48, bearing: -12 },
    focusCircuitId: null,
    showNetwork: true,
    heroPoiId: 'POI-001',
    isochroneCenterId: null,
    routeSpec: null,
    highlightLabel: { fr: 'Sources Ouvertes', en: 'Authoritative Open Data' },
    highlightValue: {
      fr: '3 circuits (418.8 km) · 10 POI photos · 14 seg. OSM',
      en: '3 circuits (418.8 km) · 10 Photo POIs · 14 OSM edges',
    },
    stack: ['3D DEM Hillshade', 'OpenStreetMap', 'Copernicus 90m', 'Go 1.22'],
  },
  {
    id: 'kroumirie-ridge',
    eyebrow: {
      fr: '02 · TRAVERSÉE DE KROUMIRIE',
      en: '02 · KROUMIRIE RIDGE TRAVERSE',
    },
    title: {
      fr: 'Des Aiguilles de Tabarka (7 m) aux crêtes d’Aïn Draham (715 m)',
      en: 'From Tabarka’s Sea Needles (7 m) to Aïn Draham Ridges (715 m)',
    },
    body: {
      fr: 'Le circuit CIR-001 gravit le col de Babouch (P17) vers Béni M’Tir, descend dans la vallée de la Medjerda jusqu’à Bulla Regia, puis rejoint la cité antique UNESCO de Dougga et Testour.',
      en: 'Circuit CIR-001 climbs the Babouch pass (P17) to Béni M’Tir, drops into the Medjerda valley at Bulla Regia, and traverses to UNESCO-listed Dougga and Testour.',
    },
    accent: '#22d3ee',
    camera: { center: [8.86, 36.73], zoom: 9.5, pitch: 58, bearing: -20 },
    focusCircuitId: 'CIR-001',
    showNetwork: false,
    heroPoiId: 'POI-005',
    isochroneCenterId: null,
    routeSpec: null,
    highlightLabel: { fr: 'Circuit CIR-001', en: 'Circuit CIR-001' },
    highlightValue: {
      fr: '170.95 km · +1 590 m D+ réel (Copernicus DEM)',
      en: '170.95 km · +1,590 m real D+ gain (Copernicus DEM)',
    },
    stack: ['CIR-001', 'P17 / P6 / P5', 'Bulla Regia', 'Dougga UNESCO'],
  },
  {
    id: 'dijkstra-driving',
    eyebrow: {
      fr: '03 · ROUTAGE DIJKSTRA MULTI-MODAL',
      en: '03 · MULTI-MODAL DIJKSTRA ROUTING',
    },
    title: {
      fr: 'Calcul d’itinéraire zéro-serveur Tabarka → Dougga UNESCO',
      en: 'Zero-Server Shortest-Path Routing: Tabarka → Dougga UNESCO',
    },
    body: {
      fr: 'Le moteur Dijkstra calcule instantanément le trajet routier optimal (SEG-012 → SEG-013 → SEG-005), avec profil altimétrique interactif, survol 3D animé et option OSRM live.',
      en: 'The embedded Dijkstra router instantly solves the fastest road itinerary (SEG-012 → SEG-013 → SEG-005), complete with interactive elevation scrubbing, animated 3D fly-through, and live OSRM.',
    },
    accent: '#f59e0b',
    camera: { center: [8.93, 36.69], zoom: 9.55, pitch: 54, bearing: 10 },
    focusCircuitId: null,
    showNetwork: true,
    heroPoiId: 'POI-007',
    isochroneCenterId: null,
    routeSpec: { originId: 'POI-001', destinationId: 'POI-007', mode: 'driving' },
    highlightLabel: { fr: 'Itinéraire calculé (Route)', en: 'Computed Route (Drive)' },
    highlightValue: {
      fr: 'Tabarka → Dougga · 136.9 km · 2 h 43 · +1 469 m D+',
      en: 'Tabarka → Dougga · 136.9 km · 2 h 43 · +1,469 m Gain',
    },
    stack: ['Dijkstra Local', '3D Fly-Through', 'Chart Scrubbing'],
  },
  {
    id: 'cork-oak-trek',
    eyebrow: {
      fr: '04 · SENTIER DES CHÊNES-LIÈGES',
      en: '04 · CORK-OAK FOREST TREKKING',
    },
    title: {
      fr: 'Aïn Draham → Béni M’Tir : temps de marche (règle de Naismith)',
      en: 'Aïn Draham → Béni M’Tir: Naismith Hiking-Time Estimation',
    },
    body: {
      fr: 'En mode Rando, le graphe privilégie le tronçon pédestre SEG-014 à travers la chênaie humide de Kroumirie et combine distance réelle et dénivelé positif Copernicus DEM.',
      en: 'In Trek mode, the router switches to foot-only forest edge SEG-014 through Kroumirie’s cork-oak canopy, combining real distance and DEM ascent via Naismith’s rule.',
    },
    accent: '#e879f9',
    camera: { center: [8.71, 36.76], zoom: 11.7, pitch: 60, bearing: -24 },
    focusCircuitId: null,
    showNetwork: true,
    heroPoiId: 'POI-004',
    isochroneCenterId: null,
    routeSpec: { originId: 'POI-004', destinationId: 'POI-005', mode: 'trekking' },
    highlightLabel: { fr: 'Tronçon Pédestre SEG-014', en: 'Foot-Only Edge SEG-014' },
    highlightValue: {
      fr: '16.2 km · 3 h 57 estimées · +201 m D+',
      en: '16.2 km · 3 h 57 est. hike · +201 m Gain',
    },
    stack: ['SEG-014', 'Naismith Rule', '3D Ridge Terrain'],
  },
  {
    id: 'isochrones-go-qa',
    eyebrow: {
      fr: '05 · ISOCHRONES & QA TOPOLOGIQUE GO',
      en: '05 · ISOCHRONES & GO SPATIAL QA',
    },
    title: {
      fr: 'Accessibilité 30 / 60 / 90 min autour d’Aïn Draham & QA 7/7',
      en: '30 / 60 / 90-Min Reachability Isochrones & 7/7 Go QA',
    },
    body: {
      fr: 'Des isochrones routiers (30, 60 et 90 min) sont calculés en direct sur le graphe OSM validé par cmd/geopipe : 7/7 contrôles réussis, 0 auto-intersection atomique, 100% FK valides.',
      en: 'Live driving isochrones (30, 60, and 90 min) render directly from the cmd/geopipe-verified OSM graph: 7/7 QA checks passed, 0 atomic edge crossings, 100% FK linked.',
    },
    accent: '#38bdf8',
    camera: { center: [8.86, 36.79], zoom: 8.5, pitch: 44, bearing: -6 },
    focusCircuitId: null,
    showNetwork: true,
    heroPoiId: 'POI-010',
    isochroneCenterId: 'POI-004',
    routeSpec: null,
    highlightLabel: { fr: 'Isochrones & validation_report.json', en: 'Isochrones & QA Report' },
    highlightValue: {
      fr: '30m / 60m / 90m depuis Aïn Draham · PASS 7/7',
      en: '30m / 60m / 90m from Aïn Draham · PASS 7/7',
    },
    stack: ['Isochrones', 'RFC 7946', 'BFS Connectivity'],
  },
  {
    id: 'explore-live-cta',
    eyebrow: {
      fr: '06 · EXPLORATION INTERACTIVE',
      en: '06 · INTERACTIVE WORKSPACE',
    },
    title: {
      fr: 'Prêt à explorer en 3D, survoler les routes et exporter',
      en: 'Ready to Explore in 3D, Fly Routes & Export Open Data',
    },
    body: {
      fr: 'Quittez la visite guidée pour activer le relief 3D, le hillshade, la galerie photo (10 sites), les isochrones par POI, le survol de route ou le téléchargement GeoJSON / R (osrm).',
      en: 'Exit the story to toggle 3D terrain, mountain hillshade, the 10-site photo strip, per-POI isochrones, 3D route fly-through, and GeoJSON / R (osrm) exports.',
    },
    accent: '#10b981',
    camera: { center: [8.96, 36.82], zoom: 8.65, pitch: 46, bearing: -10 },
    focusCircuitId: null,
    showNetwork: true,
    heroPoiId: 'POI-002',
    isochroneCenterId: null,
    routeSpec: null,
    highlightLabel: { fr: 'Raccourcis Clavier', en: 'Keyboard Controls' },
    highlightValue: {
      fr: 'Touches 1–2 Modes · ←/→ Chapitres · Esc Fermer',
      en: 'Keys 1–2 Modes · ←/→ Chapters · Esc Close',
    },
    stack: ['MapLibre GL 5', 'React 19', 'R osrm / sf', 'GitHub Pages'],
  },
];

function ChapterIcon({ id }: { id: string }) {
  if (id === 'open-data-overview') return <Database size={14} />;
  if (id === 'kroumirie-ridge') return <Mountain size={14} />;
  if (id === 'dijkstra-driving') return <Navigation size={14} />;
  if (id === 'cork-oak-trek') return <Footprints size={14} />;
  if (id === 'isochrones-go-qa') return <ShieldCheck size={14} />;
  return <Sparkles size={14} />;
}

interface StoryTourProps {
  lang: Lang;
  pois: POIsCollection;
  chapterIndex: number;
  onChangeChapter: (index: number) => void;
  onExitStory: () => void;
  onOpenLightbox: (poi: POIProperties) => void;
}

export function StoryTour({
  lang,
  pois,
  chapterIndex,
  onChangeChapter,
  onExitStory,
  onOpenLightbox,
}: StoryTourProps) {
  const [autoPlay, setAutoPlay] = useState(true);
  const chapter = STORY_CHAPTERS[chapterIndex] ?? STORY_CHAPTERS[0];
  const heroPoi = pois.features.find((f) => f.properties.id === chapter.heroPoiId)?.properties ?? null;

  useEffect(() => {
    if (!autoPlay) return;
    const id = window.setTimeout(() => {
      onChangeChapter((chapterIndex + 1) % STORY_CHAPTERS.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearTimeout(id);
  }, [autoPlay, chapterIndex, onChangeChapter]);

  const goPrev = () => {
    setAutoPlay(false);
    onChangeChapter((chapterIndex - 1 + STORY_CHAPTERS.length) % STORY_CHAPTERS.length);
  };

  const goNext = () => {
    setAutoPlay(false);
    onChangeChapter((chapterIndex + 1) % STORY_CHAPTERS.length);
  };

  return (
    <aside className="story-card !p-0" aria-label="Kroumirie Atlas Guided StoryMap">
      <div className="story-progress-track !z-20">
        {autoPlay ? (
          <div
            key={`${chapter.id}-auto`}
            className="story-progress-fill story-progress-animated"
            style={{
              background: chapter.accent,
              animationDuration: `${AUTO_ADVANCE_MS}ms`,
            }}
          />
        ) : (
          <div
            className="story-progress-fill"
            style={{
              width: `${((chapterIndex + 1) / STORY_CHAPTERS.length) * 100}%`,
              background: chapter.accent,
            }}
          />
        )}
      </div>

      {/* Real verified Wikimedia Commons Hero Photo Header */}
      {heroPoi?.photo_url && (
        <div
          onClick={() => {
            setAutoPlay(false);
            onOpenLightbox(heroPoi);
          }}
          className="group relative h-[128px] w-full cursor-pointer overflow-hidden bg-slate-950"
          title={lang === 'fr' ? 'Agrandir la photo' : 'Enlarge photo'}
        >
          <img
            key={heroPoi.photo_url}
            src={heroPoi.photo_url}
            alt={lang === 'fr' ? heroPoi.name_fr : heroPoi.name_en}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090e1a] via-[#090e1a]/30 to-black/35" />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExitStory();
            }}
            aria-label={lang === 'fr' ? 'Quitter le récit' : 'Exit guided story'}
            className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur transition hover:bg-black/85"
          >
            <X size={13} />
          </button>

          <div className="absolute bottom-2 left-3 right-3 flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-[10.5px] font-semibold text-white/95 drop-shadow">
                {lang === 'fr' ? heroPoi.name_fr : heroPoi.name_en}
              </div>
              <div className="truncate font-mono-data text-[8.5px] text-slate-300/90">
                {heroPoi.elevation_m} m DEM · {heroPoi.photo_credit}
              </div>
            </div>
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white/90 transition group-hover:bg-black/85">
              <Maximize2 size={11} />
            </span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2.5 px-4 pb-3.5 pt-2.5">
        <div className="story-header !mt-0">
          <div className="story-eyebrow-wrap">
            <span className="story-icon-badge" style={{ background: chapter.accent }}>
              <ChapterIcon id={chapter.id} />
            </span>
            <span className="story-eyebrow" style={{ color: chapter.accent }}>
              {chapter.eyebrow[lang]}
            </span>
          </div>
        </div>

        <div key={`${chapter.id}-${lang}`} className="story-content-fade !gap-2">
          <h2 className="story-title !text-[15px]">{chapter.title[lang]}</h2>
          <p className="story-body !text-[11.5px]">{chapter.body[lang]}</p>

          <div className="story-highlight !py-1.5">
            <span>{chapter.highlightLabel[lang]}</span>
            <strong>{chapter.highlightValue[lang]}</strong>
          </div>

          <div className="story-stack-row">
            {chapter.stack.map((tech) => (
              <span key={tech} className="story-tech-pill">
                {tech}
              </span>
            ))}
          </div>
        </div>

        <div className="story-dots" role="tablist" aria-label="Story Chapters">
          {STORY_CHAPTERS.map((ch, idx) => (
            <button
              key={ch.id}
              type="button"
              role="tab"
              aria-selected={idx === chapterIndex}
              aria-label={`Chapter ${idx + 1}: ${ch.title[lang]}`}
              className={`story-dot ${idx === chapterIndex ? 'active' : ''}`}
              style={idx === chapterIndex ? { background: chapter.accent } : undefined}
              onClick={() => {
                setAutoPlay(false);
                onChangeChapter(idx);
              }}
            />
          ))}
        </div>

        <div className="story-footer">
          <div className="story-nav-left">
            <button
              type="button"
              className="story-nav-btn"
              onClick={goPrev}
              aria-label={lang === 'fr' ? 'Chapitre précédent' : 'Previous chapter'}
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              className="story-nav-btn"
              onClick={() => setAutoPlay((p) => !p)}
              aria-label={autoPlay ? 'Pause auto-play' : 'Resume auto-play'}
            >
              {autoPlay ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              type="button"
              className="story-nav-btn"
              onClick={goNext}
              aria-label={lang === 'fr' ? 'Chapitre suivant' : 'Next chapter'}
            >
              <ArrowRight size={14} />
            </button>
            <span className="story-counter">
              {chapterIndex + 1} / {STORY_CHAPTERS.length}
            </span>
          </div>

          <button
            type="button"
            className="story-explore-btn"
            onClick={onExitStory}
          >
            <Compass size={13} />
            <span>{lang === 'fr' ? 'Explorer' : 'Explore Live'}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

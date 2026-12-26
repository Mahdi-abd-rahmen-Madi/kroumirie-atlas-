import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Database,
  Footprints,
  Mountain,
  Navigation,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { Lang, RouteMode, StoryCamera } from '../types/atlas';

export interface StoryChapter {
  id: string;
  eyebrow: Record<Lang, string>;
  title: Record<Lang, string>;
  body: Record<Lang, string>;
  accent: string;
  camera: StoryCamera;
  focusCircuitId: string | null;
  showNetwork: boolean;
  routeSpec?: {
    originId: string;
    destinationId: string;
    mode: RouteMode;
  } | null;
  highlightLabel: Record<Lang, string>;
  highlightValue: Record<Lang, string>;
  stack: string[];
}

const AUTO_ADVANCE_MS = 7000;

export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'open-data-overview',
    eyebrow: {
      fr: '01 · DONNÉES OUVERTES TUNISIE',
      en: '01 · REAL TUNISIAN OPEN DATA',
    },
    title: {
      fr: 'Cartographier le Nord-Ouest Tunisien sur 650 km de routes OSM',
      en: 'Mapping Northwestern Tunisia Across 650 km of Real OSM Roads',
    },
    body: {
      fr: 'Kroumirie Atlas assemble 10 sites naturels, géologiques et UNESCO de Tabarka à l’Ichkeul, adossés au vrai réseau routier OpenStreetMap (OSRM) et aux altitudes réelles Copernicus DEM GLO-90 (7 m à 715 m).',
      en: 'Kroumirie Atlas unifies 10 natural, geological, and UNESCO landmarks from Tabarka to Lake Ichkeul — powered by real OpenStreetMap road geometries (OSRM) and Copernicus DEM GLO-90 elevations (7 m to 715 m).',
    },
    accent: '#10b981',
    camera: { center: [8.96, 36.82], zoom: 8.65, pitch: 40, bearing: -10 },
    focusCircuitId: null,
    showNetwork: true,
    routeSpec: null,
    highlightLabel: { fr: 'Sources Ouvertes', en: 'Authoritative Open Data' },
    highlightValue: {
      fr: '3 circuits (418.8 km) · 10 POI · 14 seg. OSM · 1 074 sommets',
      en: '3 circuits (418.8 km) · 10 POIs · 14 OSM edges · 1,074 vertices',
    },
    stack: ['OpenStreetMap', 'OSRM', 'Copernicus DEM 90m', 'Go 1.22'],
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
    camera: { center: [8.88, 36.73], zoom: 9.45, pitch: 52, bearing: -16 },
    focusCircuitId: 'CIR-001',
    showNetwork: false,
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
      fr: 'Le moteur Dijkstra embarqué calcule instantanément le trajet routier optimal (SEG-012 → SEG-013 → SEG-005) en excluant les sentiers pédestres, avec profil altimétrique réel et option OSRM live.',
      en: 'The embedded Dijkstra router instantly solves the fastest road itinerary (SEG-012 → SEG-013 → SEG-005), avoiding foot-only trails, with real DEM elevation profiles and optional live OSRM.',
    },
    accent: '#f59e0b',
    camera: { center: [8.93, 36.69], zoom: 9.55, pitch: 48, bearing: 10 },
    focusCircuitId: null,
    showNetwork: true,
    routeSpec: { originId: 'POI-001', destinationId: 'POI-007', mode: 'driving' },
    highlightLabel: { fr: 'Itinéraire calculé (Route)', en: 'Computed Route (Drive)' },
    highlightValue: {
      fr: 'Tabarka → Dougga · 136.9 km · 2 h 43 · +1 469 m D+',
      en: 'Tabarka → Dougga · 136.9 km · 2 h 43 · +1,469 m Gain',
    },
    stack: ['Dijkstra Local', 'OSRM Live Toggle', 'GeoJSON Export'],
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
      fr: 'En mode Rando, le graphe privilégie le tronçon pédestre SEG-014 à travers la chênaie humide de Kroumirie et combine distance réelle et dénivelé positif Copernicus DEM pour estimer le temps de parcours.',
      en: 'In Trek mode, the router switches to foot-only forest edge SEG-014 through Kroumirie’s cork-oak canopy, combining real distance and DEM ascent via Naismith’s rule.',
    },
    accent: '#e879f9',
    camera: { center: [8.71, 36.76], zoom: 11.75, pitch: 54, bearing: -24 },
    focusCircuitId: null,
    showNetwork: true,
    routeSpec: { originId: 'POI-004', destinationId: 'POI-005', mode: 'trekking' },
    highlightLabel: { fr: 'Tronçon Pédestre SEG-014', en: 'Foot-Only Edge SEG-014' },
    highlightValue: {
      fr: '16.2 km · 3 h 57 estimées · +201 m D+',
      en: '16.2 km · 3 h 57 est. hike · +201 m Gain',
    },
    stack: ['SEG-014', 'Naismith Rule', 'Cork-Oak Forest'],
  },
  {
    id: 'automated-go-qa',
    eyebrow: {
      fr: '05 · CONTRÔLE TOPOLOGIQUE GO',
      en: '05 · AUTOMATED GO SPATIAL QA',
    },
    title: {
      fr: '7/7 contrôles automatisés sur les Mogods, l’Ichkeul et la Medjerda',
      en: '7/7 Automated QA Checks Across Mogods, Ichkeul & Medjerda',
    },
    body: {
      fr: 'À chaque build, cmd/geopipe audite l’emprise WGS84, la validité RFC 7946, l’accrochage routier OSM, l’absence d’auto-intersection sur les 14 tronçons atomiques, les clés étrangères et la connexité BFS.',
      en: 'On every build, cmd/geopipe audits WGS84 bounds, RFC 7946 validity, OSM road snapping, zero self-intersections across all 14 atomic edges, FK integrity, and BFS graph connectivity.',
    },
    accent: '#38bdf8',
    camera: { center: [8.96, 36.85], zoom: 8.35, pitch: 40, bearing: -4 },
    focusCircuitId: null,
    showNetwork: true,
    routeSpec: null,
    highlightLabel: { fr: 'Rapport validation_report.json', en: 'validation_report.json' },
    highlightValue: {
      fr: 'PASS 7/7 · 0 auto-intersection (14 seg.) · 100% FK valides',
      en: 'PASS 7/7 · 0 atomic edge crossings · 100% FK linked',
    },
    stack: ['RFC 7946', '2D Orientation Test', 'BFS Connectivity'],
  },
  {
    id: 'explore-live-cta',
    eyebrow: {
      fr: '06 · EXPLORATION INTERACTIVE',
      en: '06 · INTERACTIVE WORKSPACE',
    },
    title: {
      fr: 'Prêt à explorer, router et exporter en GeoJSON / R (osrm)',
      en: 'Ready to Explore, Route & Export GeoJSON / R (osrm)',
    },
    body: {
      fr: 'Quittez la visite guidée pour basculer les fonds (Sombre, Topo, Satellite), inspecter chaque site, calculer vos propres itinéraires ou télécharger le schéma ISO 19115 et le script R/osrm compagnon.',
      en: 'Exit the guided story to switch basemaps (Dark, Topo, Satellite), inspect any site, compute custom routes, or download ISO 19115 datasets and the companion R/osrm script.',
    },
    accent: '#10b981',
    camera: { center: [8.96, 36.82], zoom: 8.65, pitch: 42, bearing: -8 },
    focusCircuitId: null,
    showNetwork: true,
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
  if (id === 'automated-go-qa') return <ShieldCheck size={14} />;
  return <Sparkles size={14} />;
}

interface StoryTourProps {
  lang: Lang;
  chapterIndex: number;
  onChangeChapter: (index: number) => void;
  onExitStory: () => void;
}

export function StoryTour({
  lang,
  chapterIndex,
  onChangeChapter,
  onExitStory,
}: StoryTourProps) {
  const [autoPlay, setAutoPlay] = useState(true);
  const chapter = STORY_CHAPTERS[chapterIndex] ?? STORY_CHAPTERS[0];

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
    <aside className="story-card" aria-label="Kroumirie Atlas Guided StoryMap">
      <div className="story-progress-track">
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

      <div className="story-header">
        <div className="story-eyebrow-wrap">
          <span className="story-icon-badge" style={{ background: chapter.accent }}>
            <ChapterIcon id={chapter.id} />
          </span>
          <span className="story-eyebrow" style={{ color: chapter.accent }}>
            {chapter.eyebrow[lang]}
          </span>
        </div>

        <button
          type="button"
          className="story-close-btn"
          onClick={onExitStory}
          aria-label={lang === 'fr' ? 'Quitter le récit' : 'Exit guided story'}
          title="Explore Live (Esc)"
        >
          <X size={14} />
        </button>
      </div>

      <div key={`${chapter.id}-${lang}`} className="story-content-fade">
        <h2 className="story-title">{chapter.title[lang]}</h2>
        <p className="story-body">{chapter.body[lang]}</p>

        <div className="story-highlight">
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
            title="Previous (←)"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            type="button"
            className="story-nav-btn"
            onClick={() => setAutoPlay((p) => !p)}
            aria-label={autoPlay ? 'Pause auto-play' : 'Resume auto-play'}
            title={autoPlay ? 'Pause' : 'Play'}
          >
            {autoPlay ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button
            type="button"
            className="story-nav-btn"
            onClick={goNext}
            aria-label={lang === 'fr' ? 'Chapitre suivant' : 'Next chapter'}
            title="Next (→)"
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
    </aside>
  );
}

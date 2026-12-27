# Kroumirie Atlas — Cartographie, Routage OSM & Qualité SIG (Nord-Ouest Tunisien)

[![Deploy to GitHub Pages](https://img.shields.io/badge/Deploy-GitHub_Pages-0F172A?logo=githubpages&logoColor=white)](.github/workflows/deploy.yml)
[![Go](https://img.shields.io/badge/Go-1.22+-00ADD8?logo=go&logoColor=white)](cmd/geopipe/main.go)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](package.json)
[![MapLibre GL JS](https://img.shields.io/badge/MapLibre_GL-5-396CB2?logo=maplibre&logoColor=white)](https://maplibre.org/)
[![Open Data](https://img.shields.io/badge/Data-OSM_%2B_Copernicus_DEM_90m-166534)](#sources-de-données-ouvertes)

Application **StoryMaps interactive** et **pipeline de qualité spatiale en Go pur** construits sur de **vraies données ouvertes du Nord-Ouest tunisien** (**Kroumirie, Mogods & vallée de la Medjerda** : Tabarka, Parc National d'El Feija, Hammam Bourguiba, Aïn Draham, Béni M'Tir, Bulla Regia, Dougga UNESCO, Testour, Cap Serrat et Parc National de l'Ichkeul UNESCO).

---

## Sources de données ouvertes

- **Réseau routier & pédestre réel :** [OpenStreetMap](https://www.openstreetmap.org/) (ODbL) extrait via [OSRM](https://project-osrm.org/) (`14` tronçons `SEG-001` à `SEG-014`).
- **Altimétrie & dénivelés réels (`D+`) :** **Copernicus DEM GLO-90** échantillonné via l'API [Open-Meteo Elevation](https://open-meteo.com/en/docs/elevation-api) (du littoral de Tabarka `7 m` aux crêtes d'Aïn Draham `715 m`).
- **Fonds de carte sans clé API :** *OpenFreeMap Dark* (tuiles vectorielles), *Esri World Topo*, et *Esri World Imagery*.

---

## Aperçu (FR)

- **Pipeline SIG & QA en Go pur (`cmd/geopipe/main.go`)** — Zéro dépendance CGo. Embarque un instantané figé (`cmd/geopipe/osm_snapshot.json`) des vraies géométries OSM et altitudes Copernicus DEM pour des builds 100 % reproductibles hors-ligne (option `-fetch` pour rafraîchir depuis les APIs publiques). Produit 5 fichiers `EPSG:4326` dans `public/data/` :
  - `circuits.geojson` — 3 itinéraires thématiques (`CIR-001` Traversée de Kroumirie & Cités Antiques, `CIR-002` Côte Sauvage des Mogods & Ichkeul UNESCO, `CIR-003` Forêts d'El Feija & Sources Thermales) avec profils altimétriques DEM réels.
  - `pois.geojson` — 10 points d'intérêt harmonisés (`POI-001` à `POI-010`) avec altitudes réelles Copernicus DEM et clé étrangère `circuit_id`.
  - `routing_network.geojson` — Graphe connexe de 14 tronçons routables OSM (`SEG-001`..`SEG-014`), incluant un sentier pédestre forestier entre Aïn Draham et Béni M'Tir (`SEG-014`).
  - `metadata.json` — Métadonnées légères **ISO 19115** (lignage, CRS, sources ouvertes, dictionnaire d'attributs FR/EN).
  - `validation_report.json` — Rapport automatisé de **7 contrôles QA** : emprise WGS84/Nord-Ouest, validité RFC 7946, continuité & accrochage routier OSM, intégrité des tronçons atomiques 2D, intégrité référentielle FK, harmonisation des IDs et connexité BFS du graphe.
- **Routage multi-modal zéro-serveur (`src/lib/router.ts`)** :
  - Moteur **Dijkstra** local sur les vrais tronçons OSM (modes *Route*, *Panoramique*, *Rando / Crête* avec règle de Naismith), support d'étape (`via`), profil altimétrique SVG et export GeoJSON.
  - Option **OSRM live** avec délai strict et bascule transparente vers le graphe local.
- **Interface StoryMap 3D & Explore Live (style OptiGrid / Sentinel NYC — `React 19 + TS + Tailwind v4 + MapLibre GL JS 5`)** :
  - **Relief 3D réel & Hillshade** : tuiles **AWS Terrarium DEM** avec exagération réglable (`1.0×`–`3.0×`), ombrage montagneux dynamique et horizon atmosphérique.
  - **Photographies réelles vérifiées** : 10 photos Wikimedia Commons intégrées aux cartes **StoryTour**, à l'inspecteur POI, au **bandeau photo** repliable et au **Lightbox** plein écran (avec crédits CC).
  - **Isochrones routiers 30 / 60 / 90 min** : calcul côté client via Dijkstra sur le graphe OSM réel (activables depuis le chapitre 5 ou depuis n'importe quel POI).
  - **Survol 3D & Scrubbing altimétrique** : survoler un profil DEM place un repère lumineux en direct sur la carte 3D (avec pente `%`), et **Survol 3D** anime la caméra le long de la route ou du circuit.
  - **Mode StoryMap guidé (6 chapitres auto-avancés)** & **Mode Explore Live** (`1 · Circuits & Routage` | `2 · QA SIG & Open Data`), 3 fonds sans clé API (*OpenFreeMap Dark*, *Topo*, *Satellite*), raccourcis clavier (`1`–`2`, `←`/`→`, `Esc`) et bascule **FR / EN**.
- **Script compagnon R (`scripts/kroumirie_routing_osrm.R`)** :
  - Workflow open source exploitant **`sf`** et **`osrm`** (alternatives hors-ligne : **`r5r`**, **`dodgr`**) pour calculer des itinéraires routiers, matrices de temps et isochrones autour d'Aïn Draham.

---

## Summary (EN)

An independent open-source **StoryMaps web application** and **pure Go spatial QA pipeline** showcasing real **Northwestern Tunisia** open geospatial data (**Kroumirie, Mogods & Tell Atlas**): **OpenStreetMap** road & trail geometries via OSRM, **Copernicus DEM GLO-90** elevation profiles via Open-Meteo (`7 m` coastal Tabarka to `715 m` Aïn Draham ridges), **7/7 automated topological QA checks**, zero-server **Dijkstra routing** with optional live OSRM fallback, a companion **R `osrm` / `sf` script**, **React 19 + MapLibre GL JS 5**, and automated **GitHub Pages** deployment.

---

## Démarrage local / Local Development

```bash
# 1. Tester et régénérer les livrables SIG + QA depuis le snapshot OSM/DEM embarqué
go test -v ./cmd/geopipe/...
pnpm run data:build          # ou : go run ./cmd/geopipe -out public/data

# Optionnel : rafraîchir les tracés réels OSM & altitudes DEM depuis les APIs publiques
pnpm run data:fetch          # ou : go run ./cmd/geopipe -fetch -out public/data

# 2. Installer et lancer le frontend
pnpm install
pnpm run dev

# 3. Vérification complète & build statique (./dist)
pnpm run typecheck
pnpm test
pnpm run build
```

### Déploiement GitHub Pages

Le workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) exécute automatiquement `go test`, `go run ./cmd/geopipe`, `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm test`, `pnpm run build` (`base: './'`), puis publie `./dist` sur GitHub Pages.

> Activez **Settings → Pages → Source: GitHub Actions** dans les paramètres du dépôt GitHub.

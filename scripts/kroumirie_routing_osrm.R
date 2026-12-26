# ==============================================================================
# Kroumirie Atlas — Routage & Isochrones du Nord-Ouest Tunisien avec R (osrm / sf)
# ------------------------------------------------------------------------------
# Script compagnon optionnel illustrant l'exploitation des données ouvertes
# produites par `cmd/geopipe` (EPSG:4326) dans un workflow R open source.
#
# Utilitaires R gratuits recommandés pour le routage :
#   - `osrm`  : client R pour Open Source Routing Machine (routes, matrices, isochrones)
#   - `r5r`   : moteur multimodal hors-ligne (marche, vélo, voiture, GTFS) via Java/R5
#   - `dodgr` : calcul de plus courts chemins sur graphe OSM local sans serveur
#
# Prérequis :
#   install.packages(c("sf", "osrm", "dplyr"))
#
# Exécution :
#   Rscript scripts/kroumirie_routing_osrm.R
# ==============================================================================

library(sf)
library(osrm)
library(dplyr)

# 1. Chargement des POI harmonisés produits par le pipeline Go
pois_path <- "public/data/pois.geojson"
if (!file.exists(pois_path)) {
  stop("Fichier introuvable. Exécutez d'abord : go run ./cmd/geopipe -out public/data")
}

pois <- st_read(pois_path, quiet = TRUE) |>
  arrange(id)

message(sprintf("POI chargés : %d entités (CRS : %s)", nrow(pois), st_crs(pois)$input))

# 2. Routage routier réel sur la séquence CIR-001 (Tabarka → Testour)
cir1_ids <- c("POI-001", "POI-004", "POI-005", "POI-006", "POI-007", "POI-008")
cir1_pts <- pois |> filter(id %in% cir1_ids) |>
  slice(match(cir1_ids, id))

# Par défaut, utilise l'instance publique de démonstration OSRM.
# Pour la production (ou hors-ligne), pointez vers un conteneur local :
# options(osrm.server = "http://localhost:5000/")
options(osrm.profile = "car")

trip_res <- osrmTrip(loc = cir1_pts, returnclass = "sf")
route_sf <- trip_res[[1]]$trip |>
  mutate(
    circuit_id = "CIR-001",
    source     = "OSRM-R"
  )

message(sprintf(
  "Itinéraire OSRM CIR-001 : %.1f km | %.0f min",
  sum(route_sf$distance),
  sum(route_sf$duration)
))

# 3. Calcul d'isochrones autour d'Aïn Draham (POI-004, crêtes de Kroumirie)
hub <- pois |> filter(id == "POI-004")
iso_sf <- osrmIsochrone(
  loc = hub,
  breaks = c(15, 30, 45, 60),
  res = 35
)

# 4. Matrice des temps de trajet (minutes) entre tous les POI du Nord-Ouest
mat <- osrmTable(loc = pois)
duration_matrix_min <- round(mat$durations, 1)
print(duration_matrix_min)

# 5. Export GeoJSON compatible avec Kroumirie Atlas, QGIS et PostGIS
out_dir <- "public/data/r_osrm_exports"
dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)

st_write(route_sf, file.path(out_dir, "cir001_osrm_route.geojson"),
         delete_dsn = TRUE, quiet = TRUE)
st_write(iso_sf, file.path(out_dir, "ain_draham_isochrones.geojson"),
         delete_dsn = TRUE, quiet = TRUE)
write.csv(duration_matrix_min,
          file.path(out_dir, "kroumirie_duration_matrix_min.csv"),
          row.names = TRUE)

message("Exports R/OSRM écrits dans : ", out_dir)

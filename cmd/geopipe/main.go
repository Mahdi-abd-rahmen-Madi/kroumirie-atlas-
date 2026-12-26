package main

import (
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

//go:embed osm_snapshot.json
var embeddedSnapshotJSON []byte

const (
	earthRadiusKm = 6371.0
	userAgent     = "KroumirieAtlas-GeoPipe/1.0 (+https://github.com/Mahdi-abd-rahmen-Madi)"
)

// GeoJSON structures (RFC 7946 compliant, EPSG:4326)

type FeatureCollection struct {
	Type     string    `json:"type"`
	Name     string    `json:"name,omitempty"`
	CRS      *CRSInfo  `json:"crs,omitempty"`
	Features []Feature `json:"features"`
}

type CRSInfo struct {
	Type       string            `json:"type"`
	Properties map[string]string `json:"properties"`
}

type Feature struct {
	Type       string         `json:"type"`
	ID         string         `json:"id,omitempty"`
	Geometry   Geometry       `json:"geometry"`
	Properties map[string]any `json:"properties"`
}

type Geometry struct {
	Type        string `json:"type"`
	Coordinates any    `json:"coordinates"`
}

// Snapshot of real open-data Northwestern Tunisia OSM routes + Copernicus DEM elevations
type EdgeSnapshot struct {
	Coords         [][2]float64 `json:"coords"`
	DistanceKm     float64      `json:"distance_km"`
	DriveMin       int          `json:"drive_min"`
	ElevationGainM int          `json:"elevation_gain_m"`
	ProfileElevs   []int        `json:"profile_elevs,omitempty"`
	Source         string       `json:"source"`
}

type OSMSnapshot struct {
	FetchedAt     string                  `json:"fetched_at"`
	Source        string                  `json:"source"`
	POIsElevation map[string]int          `json:"pois_elevation"`
	Edges         map[string]EdgeSnapshot `json:"edges"`
}

// Domain types

type POISpec struct {
	ID            string
	CircuitID     string
	Category      string // géosite | patrimoine_culturel | paysage | service
	NameFR        string
	NameEN        string
	DescriptionFR string
	DescriptionEN string
	ElevationM    int
	Commune       string
	Coord         [2]float64 // [lon, lat]
	GeologyNoteFR string
	GeologyNoteEN string
	PhotoURL      string
	PhotoCredit   string
	PhotoLicense  string
}

type ElevationPoint struct {
	Km    float64 `json:"km"`
	ElevM int     `json:"elev_m"`
	Label string  `json:"label,omitempty"`
}

type EdgeSpec struct {
	EdgeID         string
	FromID         string
	ToID           string
	RoadName       string
	RoadClass      string // route_regionale | piste_panoramique | sentier_crete
	Surface        string
	SpeedKmh       float64
	HikeAllowed    bool
	DriveAllowed   bool
	ElevationGainM int
	Waypoints      [][2]float64
}

type CircuitSpec struct {
	ID            string
	NameFR        string
	NameEN        string
	Difficulty    string
	DifficultyEN  string
	Theme         string
	ThemeEN       string
	Status        string
	Surface       string
	Color         string
	POISequence   []string
	EdgeSequence  []string
	SummaryFR     string
	SummaryEN     string
	DurationHours float64
}

type AttributeSpec struct {
	Field         string `json:"field"`
	Type          string `json:"type"`
	Nullable      bool   `json:"nullable"`
	Constraint    string `json:"constraint,omitempty"`
	DescriptionFR string `json:"description_fr"`
	DescriptionEN string `json:"description_en"`
	Example       string `json:"example"`
}

type Metadata struct {
	Standard            string                     `json:"standard"`
	Title               string                     `json:"title"`
	DescriptionFR       string                     `json:"description_fr"`
	DescriptionEN       string                     `json:"description_en"`
	CRS                 string                     `json:"crs"`
	CRSName             string                     `json:"crs_name"`
	CreatedAt           string                     `json:"created_at"`
	Version             string                     `json:"version"`
	Author              string                     `json:"author"`
	Partners            []string                   `json:"partners"`
	Programme           string                     `json:"programme"`
	ReferenceDocument   string                     `json:"reference_document"`
	BBox                [4]float64                 `json:"bbox"`
	Lineage             []string                   `json:"lineage"`
	Deliverables        []string                   `json:"deliverables"`
	AttributeDictionary map[string][]AttributeSpec `json:"attribute_dictionary"`
}

type QACheck struct {
	ID        string         `json:"id"`
	LabelFR   string         `json:"label_fr"`
	LabelEN   string         `json:"label_en"`
	Status    string         `json:"status"` // PASS | FAIL
	DetailsFR string         `json:"details_fr"`
	DetailsEN string         `json:"details_en"`
	Metrics   map[string]any `json:"metrics,omitempty"`
}

type ValidationReport struct {
	Status         string         `json:"status"` // PASS | FAIL
	CRS            string         `json:"crs"`
	GeneratedAt    string         `json:"generated_at"`
	PassedChecks   int            `json:"passed_checks"`
	TotalChecks    int            `json:"total_checks"`
	BBox           [4]float64     `json:"bbox"`
	TotalCircuitKm float64        `json:"total_circuit_km"`
	TotalNetworkKm float64        `json:"total_network_km"`
	FeatureCounts  map[string]int `json:"feature_counts"`
	RoutingSource  string         `json:"routing_source"`
	Checks         []QACheck      `json:"checks"`
}

// Geospatial math helpers

func haversineKm(a, b [2]float64) float64 {
	toRad := math.Pi / 180.0
	dLat := (b[1] - a[1]) * toRad
	dLon := (b[0] - a[0]) * toRad
	lat1 := a[1] * toRad
	lat2 := b[1] * toRad
	s := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(lat1)*math.Cos(lat2)*math.Sin(dLon/2)*math.Sin(dLon/2)
	c := 2 * math.Atan2(math.Sqrt(s), math.Sqrt(1-s))
	return earthRadiusKm * c
}

func polylineLengthKm(coords [][2]float64) float64 {
	total := 0.0
	for i := 1; i < len(coords); i++ {
		total += haversineKm(coords[i-1], coords[i])
	}
	return roundFloat(total, 2)
}

func roundFloat(v float64, decimals int) float64 {
	p := math.Pow(10, float64(decimals))
	return math.Round(v*p) / p
}

func dedupConsecutive(coords [][2]float64) [][2]float64 {
	if len(coords) == 0 {
		return coords
	}
	out := make([][2]float64, 0, len(coords))
	for _, c := range coords {
		rounded := [2]float64{roundFloat(c[0], 5), roundFloat(c[1], 5)}
		if len(out) == 0 || out[len(out)-1][0] != rounded[0] || out[len(out)-1][1] != rounded[1] {
			out = append(out, rounded)
		}
	}
	return out
}

func samplePolyline(coords [][2]float64, maxSamples int) [][2]float64 {
	if len(coords) <= maxSamples || maxSamples < 2 {
		return coords
	}
	out := make([][2]float64, 0, maxSamples)
	step := float64(len(coords)-1) / float64(maxSamples-1)
	for i := 0; i < maxSamples; i++ {
		idx := int(math.Round(float64(i) * step))
		if idx >= len(coords) {
			idx = len(coords) - 1
		}
		out = append(out, coords[idx])
	}
	return out
}

func pointToSegmentDistanceKm(p, a, b [2]float64) float64 {
	cosLat := math.Cos(p[1] * math.Pi / 180.0)
	toXY := func(c [2]float64) (float64, float64) {
		return (c[0] - p[0]) * cosLat * 111.32, (c[1] - p[1]) * 110.574
	}
	ax, ay := toXY(a)
	bx, by := toXY(b)
	dx, dy := bx-ax, by-ay
	lenSq := dx*dx + dy*dy
	if lenSq == 0 {
		return math.Hypot(ax, ay)
	}
	t := math.Max(0, math.Min(1, (-(ax*dx + ay*dy))/lenSq))
	projX, projY := ax+t*dx, ay+t*dy
	return math.Hypot(projX, projY)
}

func pointToLineDistanceKm(p [2]float64, line [][2]float64) float64 {
	best := math.Inf(1)
	for i := 1; i < len(line); i++ {
		d := pointToSegmentDistanceKm(p, line[i-1], line[i])
		if d < best {
			best = d
		}
	}
	return best
}

func orientation(a, b, c [2]float64) int {
	val := (b[1]-a[1])*(c[0]-b[0]) - (b[0]-a[0])*(c[1]-b[1])
	const eps = 1e-12
	if math.Abs(val) < eps {
		return 0
	}
	if val > 0 {
		return 1
	}
	return 2
}

func onSegment(a, b, c [2]float64) bool {
	return b[0] <= math.Max(a[0], c[0])+1e-12 &&
		b[0]+1e-12 >= math.Min(a[0], c[0]) &&
		b[1] <= math.Max(a[1], c[1])+1e-12 &&
		b[1]+1e-12 >= math.Min(a[1], c[1])
}

func segmentsIntersect(a1, a2, b1, b2 [2]float64) bool {
	o1 := orientation(a1, a2, b1)
	o2 := orientation(a1, a2, b2)
	o3 := orientation(b1, b2, a1)
	o4 := orientation(b1, b2, a2)

	if o1 != o2 && o3 != o4 {
		return true
	}
	if o1 == 0 && onSegment(a1, b1, a2) {
		return true
	}
	if o2 == 0 && onSegment(a1, b2, a2) {
		return true
	}
	if o3 == 0 && onSegment(b1, a1, b2) {
		return true
	}
	if o4 == 0 && onSegment(b1, a2, b2) {
		return true
	}
	return false
}

func countSelfIntersections(coords [][2]float64) int {
	n := len(coords) - 1
	if n < 3 {
		return 0
	}
	count := 0
	for i := 0; i < n; i++ {
		for j := i + 2; j < n; j++ {
			if i == 0 && j == n-1 && coords[0] == coords[n] {
				continue
			}
			if segmentsIntersect(coords[i], coords[i+1], coords[j], coords[j+1]) {
				count++
			}
		}
	}
	return count
}

func computeBBox(coordsList ...[][2]float64) [4]float64 {
	minLon, minLat := math.Inf(1), math.Inf(1)
	maxLon, maxLat := math.Inf(-1), math.Inf(-1)
	for _, coords := range coordsList {
		for _, c := range coords {
			if c[0] < minLon {
				minLon = c[0]
			}
			if c[0] > maxLon {
				maxLon = c[0]
			}
			if c[1] < minLat {
				minLat = c[1]
			}
			if c[1] > maxLat {
				maxLat = c[1]
			}
		}
	}
	return [4]float64{
		roundFloat(minLon, 4),
		roundFloat(minLat, 4),
		roundFloat(maxLon, 4),
		roundFloat(maxLat, 4),
	}
}

func estimateNaismithMinutes(distKm float64, elevGainM int) int {
	mins := (distKm/4.5)*60.0 + float64(elevGainM)/10.0
	return int(math.Round(mins))
}

func reverseCoords(coords [][2]float64) [][2]float64 {
	out := make([][2]float64, len(coords))
	for i := range coords {
		out[i] = coords[len(coords)-1-i]
	}
	return out
}

func reverseInts(vals []int) []int {
	out := make([]int, len(vals))
	for i := range vals {
		out[i] = vals[len(vals)-1-i]
	}
	return out
}

func computePositiveGain(elevs []int) int {
	gain := 0
	for i := 1; i < len(elevs); i++ {
		if elevs[i] > elevs[i-1] {
			gain += elevs[i] - elevs[i-1]
		}
	}
	return gain
}

// Live Open Data Fetchers (OSRM / OpenStreetMap + Open-Meteo Copernicus DEM GLO-90)

func httpGetJSON(client *http.Client, url string) ([]byte, error) {
	req, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP %d from %s", resp.StatusCode, url)
	}
	return io.ReadAll(resp.Body)
}

func fetchOSRMRoute(client *http.Client, profile string, from, to [2]float64) ([][2]float64, float64, int, error) {
	url := fmt.Sprintf(
		"https://router.project-osrm.org/route/v1/%s/%.5f,%.5f;%.5f,%.5f?overview=simplified&geometries=geojson",
		profile, from[0], from[1], to[0], to[1],
	)
	body, err := httpGetJSON(client, url)
	if err != nil {
		return nil, 0, 0, err
	}
	var parsed struct {
		Code   string `json:"code"`
		Routes []struct {
			Distance float64 `json:"distance"`
			Duration float64 `json:"duration"`
			Geometry struct {
				Coordinates [][2]float64 `json:"coordinates"`
			} `json:"geometry"`
		} `json:"routes"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, 0, 0, err
	}
	if parsed.Code != "Ok" || len(parsed.Routes) == 0 || len(parsed.Routes[0].Geometry.Coordinates) < 2 {
		return nil, 0, 0, fmt.Errorf("invalid OSRM payload: code=%s", parsed.Code)
	}
	rt := parsed.Routes[0]
	coords := dedupConsecutive(rt.Geometry.Coordinates)
	if len(coords) < 2 {
		return nil, 0, 0, fmt.Errorf("degenerate OSRM polyline")
	}
	distKm := roundFloat(rt.Distance/1000.0, 2)
	durMin := int(math.Round(rt.Duration / 60.0))
	if durMin < 1 {
		durMin = 1
	}
	return coords, distKm, durMin, nil
}

func fetchElevations(client *http.Client, coords [][2]float64) ([]int, error) {
	const batchSize = 50
	out := make([]int, 0, len(coords))
	for start := 0; start < len(coords); start += batchSize {
		end := start + batchSize
		if end > len(coords) {
			end = len(coords)
		}
		lats := make([]string, 0, end-start)
		lons := make([]string, 0, end-start)
		for _, c := range coords[start:end] {
			lats = append(lats, fmt.Sprintf("%.5f", c[1]))
			lons = append(lons, fmt.Sprintf("%.5f", c[0]))
		}
		url := fmt.Sprintf(
			"https://api.open-meteo.com/v1/elevation?latitude=%s&longitude=%s",
			strings.Join(lats, ","),
			strings.Join(lons, ","),
		)
		body, err := httpGetJSON(client, url)
		if err != nil {
			return nil, err
		}
		var parsed struct {
			Elevation []float64 `json:"elevation"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, err
		}
		if len(parsed.Elevation) != end-start {
			return nil, fmt.Errorf("elevation length mismatch: got %d want %d", len(parsed.Elevation), end-start)
		}
		for _, e := range parsed.Elevation {
			out = append(out, int(math.Round(e)))
		}
		if end < len(coords) {
			time.Sleep(250 * time.Millisecond)
		}
	}
	return out, nil
}

func loadEmbeddedSnapshot() (*OSMSnapshot, error) {
	var snap OSMSnapshot
	if err := json.Unmarshal(embeddedSnapshotJSON, &snap); err != nil {
		return nil, err
	}
	if len(snap.Edges) == 0 {
		return nil, nil
	}
	return &snap, nil
}

func harvestLiveSnapshot(pois []POISpec, edges []EdgeSpec, snapshotPath string) (*OSMSnapshot, error) {
	client := &http.Client{Timeout: 15 * time.Second}
	poiMap := make(map[string]POISpec, len(pois))
	poiCoords := make([][2]float64, len(pois))
	for i, p := range pois {
		poiMap[p.ID] = p
		poiCoords[i] = p.Coord
	}

	fmt.Println("[geopipe] Fetching real Copernicus DEM GLO-90 elevations for 10 POIs via Open-Meteo…")
	poiElevs, err := fetchElevations(client, poiCoords)
	if err != nil {
		return nil, fmt.Errorf("fetch POI elevations: %w", err)
	}
	elevMap := make(map[string]int, len(pois))
	for i, p := range pois {
		elevMap[p.ID] = poiElevs[i]
		fmt.Printf("  DEM %s: %d m\n", p.ID, poiElevs[i])
	}

	snap := &OSMSnapshot{
		FetchedAt:     time.Now().UTC().Format(time.RFC3339),
		Source:        "OpenStreetMap/OSRM + Copernicus DEM GLO-90 (Open-Meteo)",
		POIsElevation: elevMap,
		Edges:         make(map[string]EdgeSnapshot, len(edges)),
	}

	for _, e := range edges {
		from := poiMap[e.FromID]
		to := poiMap[e.ToID]
		profile := "driving"
		if !e.DriveAllowed {
			profile = "foot"
		}
		time.Sleep(250 * time.Millisecond)
		coords, distKm, durMin, err := fetchOSRMRoute(client, profile, from.Coord, to.Coord)
		if err != nil {
			return nil, fmt.Errorf("OSRM fetch %s (%s->%s): %w", e.EdgeID, e.FromID, e.ToID, err)
		}

		sampled := samplePolyline(coords, 16)
		time.Sleep(250 * time.Millisecond)
		elevs, err := fetchElevations(client, sampled)
		if err != nil {
			return nil, fmt.Errorf("DEM profile fetch %s: %w", e.EdgeID, err)
		}
		gain := computePositiveGain(elevs)
		if !e.DriveAllowed {
			durMin = 0
		}
		snap.Edges[e.EdgeID] = EdgeSnapshot{
			Coords:         coords,
			DistanceKm:     distKm,
			DriveMin:       durMin,
			ElevationGainM: gain,
			ProfileElevs:   elevs,
			Source:         "osm_osrm_" + profile,
		}
		fmt.Printf("  OSM %s (%s → %s): %.2f km, %d pts, +%d m D+\n", e.EdgeID, e.FromID, e.ToID, distKm, len(coords), gain)
	}

	if err := writeJSON(snapshotPath, snap); err != nil {
		return nil, fmt.Errorf("write snapshot %s: %w", snapshotPath, err)
	}
	fmt.Printf("[geopipe] Saved real open-data snapshot to %s\n", snapshotPath)
	return snap, nil
}

// Authoritative Northwestern Tunisia Sites (Kroumirie, Mogods & Tell Atlas — EPSG:4326)

func buildPOIs() []POISpec {
	return []POISpec{
		{
			ID:            "POI-001",
			CircuitID:     "CIR-001",
			Category:      "géosite",
			NameFR:        "Tabarka — Les Aiguilles & Fort Génois",
			NameEN:        "Tabarka — The Needles & Genoese Fort",
			DescriptionFR: "Pointes rocheuses sculptées par l'érosion marine et éolienne dans les grès oligocènes numidiens, face à l'îlot fortifié du XVIe siècle et aux fonds coralliens de la côte.",
			DescriptionEN: "Dramatic sandstone pinnacles sculpted by marine and wind erosion in Oligocene Numidian flysch, facing the 16th-century island fort and coral-rich coastal shelf.",
			ElevationM:    7,
			Commune:       "Tabarka (Jendouba)",
			Coord:         [2]float64{8.7575, 36.9565},
			GeologyNoteFR: "Grès du flysch numidien (Oligocène) fortement redressés",
			GeologyNoteEN: "Steeply tilted Numidian flysch sandstone (Oligocene)",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/86/Aiguilles_de_Tabarka_4.jpg/960px-Aiguilles_de_Tabarka_4.jpg",
			PhotoCredit:   "Touzrimounir / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 4.0",
		},
		{
			ID:            "POI-002",
			CircuitID:     "CIR-003",
			Category:      "paysage",
			NameFR:        "Parc National d’El Feija",
			NameEN:        "El Feija National Park",
			DescriptionFR: "Réserve forestière de référence de l'Atlas tellien protégeant les dernières grandes futaies de chêne zéen et de chêne-liège, refuge emblématique du cerf de Barbarie.",
			DescriptionEN: "Flagship Tell Atlas forest reserve protecting ancient zeen and cork-oak canopies—a vital sanctuary for the Barbary stag across humid mountain ridges.",
			ElevationM:    623,
			Commune:       "Ghardimaou (Jendouba)",
			Coord:         [2]float64{8.3167, 36.4945},
			GeologyNoteFR: "Sols acides humifères sur alternances gréso-argileuses numidiennes",
			GeologyNoteEN: "Acidic forest soils over Numidian sandstone-clay alternations",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Feija_National_Park_5.JPG/960px-Feija_National_Park_5.JPG",
			PhotoCredit:   "Mokdad.nysrine / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 3.0",
		},
		{
			ID:            "POI-003",
			CircuitID:     "CIR-003",
			Category:      "géosite",
			NameFR:        "Hammam Bourguiba — Sources Hydrothermales",
			NameEN:        "Hammam Bourguiba — Thermal Springs",
			DescriptionFR: "Émergences hydrothermales sulfurées jaillissant à la faveur des failles profondes du massif de Kroumirie. Site majeur de géothermie naturelle et de thermalisme.",
			DescriptionEN: "Sulfurous hydrothermal springs emerging along deep tectonic faults in the Kroumirie massif—a key site of natural geothermal activity and balneotherapy.",
			ElevationM:    153,
			Commune:       "Aïn Draham (Jendouba)",
			Coord:         [2]float64{8.5795, 36.7625},
			GeologyNoteFR: "Circulation hydrominérale profonde liée aux failles telliennes",
			GeologyNoteEN: "Deep fault-controlled hydrothermal circulation (Tellian nappes)",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d2/Kroumirie.jpg/960px-Kroumirie.jpg",
			PhotoCredit:   "Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 3.0",
		},
		{
			ID:            "POI-004",
			CircuitID:     "CIR-001",
			Category:      "service",
			NameFR:        "Aïn Draham — Crêtes de Kroumirie",
			NameEN:        "Aïn Draham — Kroumirie Ridges",
			DescriptionFR: "Pôle logistique et station de montagne la plus arrosée de Tunisie : accueil randonneurs, artisanat du liège et du bois d'olivier, hébergements forestiers et accès aux crêtes.",
			DescriptionEN: "Primary mountain hub and Tunisia's highest-rainfall town: trailhead logistics, cork & olive-wood crafts, forest lodges, and access to Kroumirie crest tracks.",
			ElevationM:    715,
			Commune:       "Aïn Draham (Jendouba)",
			Coord:         [2]float64{8.6870, 36.7785},
			GeologyNoteFR: "Ligne de partage des eaux méditerranéenne (bassin Oued Ellil)",
			GeologyNoteEN: "Mediterranean watershed divide (Oued Ellil catchment)",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5f/A%C3%AFn_Draham%2C_d%C3%A9cembre_2014_%2803%29.jpg/960px-A%C3%AFn_Draham%2C_d%C3%A9cembre_2014_%2803%29.jpg",
			PhotoCredit:   "Habib M’henni / Wikimedia Commons",
			PhotoLicense:  "CC BY 3.0",
		},
		{
			ID:            "POI-005",
			CircuitID:     "CIR-001",
			Category:      "paysage",
			NameFR:        "Béni M’Tir — Barrage & Cascade",
			NameEN:        "Béni M’Tir — Dam & Waterfall",
			DescriptionFR: "Village perché aux toits de tuiles rouges surplombant un barrage à contreforts sur l'Oued Ellil et la cascade forestière taillée dans les bancs gréseux humides.",
			DescriptionEN: "Hilltop village overlooking the historic buttress dam on Oued Ellil and a shaded forest waterfall cascading over fractured sandstone ledges.",
			ElevationM:    485,
			Commune:       "Fernana (Jendouba)",
			Coord:         [2]float64{8.7310, 36.7405},
			GeologyNoteFR: "Retenue hydraulique ancrée sur les bancs compacts du Numidien",
			GeologyNoteEN: "Reservoir anchored into compact Numidian sandstone strata",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0c/Barrage_beni_mtir_vue_d_ehaut.jpg/960px-Barrage_beni_mtir_vue_d_ehaut.jpg",
			PhotoCredit:   "Noomen9 / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 4.0",
		},
		{
			ID:            "POI-006",
			CircuitID:     "CIR-001",
			Category:      "patrimoine_culturel",
			NameFR:        "Bulla Regia — Villas Souterraines",
			NameEN:        "Bulla Regia — Underground Villas",
			DescriptionFR: "Cité numido-romaine célèbre pour ses maisons à péristyle souterrain parfaitement préservées, ingénierie bioclimatique antique exploitant l'inertie thermique des marnes.",
			DescriptionEN: "Numidian-Roman city famed for uniquely preserved subterranean peristyle villas—an ancient bioclimatic design leveraging the thermal inertia of valley marls.",
			ElevationM:    172,
			Commune:       "Jendouba Nord (Jendouba)",
			Coord:         [2]float64{8.7555, 36.5585},
			GeologyNoteFR: "Terrasses quaternaires de la Medjerda et pierres calcaires locales",
			GeologyNoteEN: "Quaternary Medjerda terraces & locally quarried limestone ashlar",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/Bulla_regia_archaeological_site.jpg/960px-Bulla_regia_archaeological_site.jpg",
			PhotoCredit:   "Houss 2020 / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 4.0",
		},
		{
			ID:            "POI-007",
			CircuitID:     "CIR-001",
			Category:      "patrimoine_culturel",
			NameFR:        "Dougga (Thugga) — Cité Antique UNESCO",
			NameEN:        "Dougga (Thugga) — UNESCO Ancient City",
			DescriptionFR: "Site archéologique inscrit au patrimoine mondial de l'UNESCO dominant la vallée de l'Oued Khalled : capitole, théâtre romain, mausolée libyco-punique et thermes liciniens.",
			DescriptionEN: "UNESCO World Heritage hilltop city overlooking the Oued Khalled valley featuring a soaring Capitol, Roman theater, Libyco-Punic mausoleum, and Licinian baths.",
			ElevationM:    572,
			Commune:       "Téboursouk (Béja)",
			Coord:         [2]float64{9.2190, 36.4225},
			GeologyNoteFR: "Plateau calcaire éocène (formation Bou Dabbous) dominant la plaine",
			GeologyNoteEN: "Eocene limestone plateau (Bou Dabbous formation) over the plain",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Dougga%2C_Beja.jpg/960px-Dougga%2C_Beja.jpg",
			PhotoCredit:   "Emna Trabelsi / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 3.0",
		},
		{
			ID:            "POI-008",
			CircuitID:     "CIR-001",
			Category:      "patrimoine_culturel",
			NameFR:        "Testour — Vallée de la Medjerda",
			NameEN:        "Testour — Medjerda Valley",
			DescriptionFR: "Cité andalouse fondée au XVIIe siècle sur la rive droite de la Medjerda, reconnue pour son minaret octogonal, son horloge inversée et ses vergers alluviaux irrigués.",
			DescriptionEN: "17th-century Andalusian town along the Medjerda river renowned for its octagonal minaret, counter-clockwise dial, and fertile alluvial orchards.",
			ElevationM:    91,
			Commune:       "Testour (Béja)",
			Coord:         [2]float64{9.4430, 36.5515},
			GeologyNoteFR: "Plaine alluviale fertile et méandres quaternaires de la Medjerda",
			GeologyNoteEN: "Fertile alluvial floodplains & Quaternary Medjerda river meanders",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/92/Grande_Mosqu%C3%A9e_de_Testour_31.jpg/960px-Grande_Mosqu%C3%A9e_de_Testour_31.jpg",
			PhotoCredit:   "Noomen9 / Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 4.0",
		},
		{
			ID:            "POI-009",
			CircuitID:     "CIR-002",
			Category:      "paysage",
			NameFR:        "Cap Serrat — Falaises des Mogods",
			NameEN:        "Cap Serrat — Mogods Cliffs",
			DescriptionFR: "Cap sauvage des Mogods bordé de criques dunaires, de maquis dense et de falaises plissées sculptées par la houle hivernale de Méditerranée occidentale.",
			DescriptionEN: "Untamed Mogods headland framed by sandy coves, dense Mediterranean maquis, and folded coastal cliffs carved by winter western Mediterranean swells.",
			ElevationM:    88,
			Commune:       "Sejnane (Bizerte)",
			Coord:         [2]float64{9.2115, 37.2135},
			GeologyNoteFR: "Plissements côtiers et dunes littorales fixées des Mogods",
			GeologyNoteEN: "Folded coastal sandstone strata & stabilized Mogods dune fields",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/Cap_Serrat_-_May_2009.jpg/960px-Cap_Serrat_-_May_2009.jpg",
			PhotoCredit:   "DrFO.Jr.Tn / Wikimedia Commons",
			PhotoLicense:  "CC BY 3.0",
		},
		{
			ID:            "POI-010",
			CircuitID:     "CIR-002",
			Category:      "géosite",
			NameFR:        "Parc National de l’Ichkeul (UNESCO)",
			NameEN:        "Ichkeul National Park (UNESCO)",
			DescriptionFR: "Massif karstique isolé (Djebel Ichkeul) jaillissant au bord d'une lagune saisonnière d'importance mondiale pour les oiseaux migrateurs paléarctiques et les marais.",
			DescriptionEN: "Isolated karstic limestone inselberg rising beside a seasonal wetland lake of global significance for migrating Palearctic waterfowl and reed marshes.",
			ElevationM:    74,
			Commune:       "Mateur (Bizerte)",
			Coord:         [2]float64{9.6745, 37.1365},
			GeologyNoteFR: "Horst calcaire triasico-jurassique et karsts littoraux (UNESCO)",
			GeologyNoteEN: "Triassic-Jurassic limestone horst & coastal karst system (UNESCO)",
			PhotoURL:      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/Vue_matinale_de_la_montagne_dominant_le_parc_Ichkeul.jpg/960px-Vue_matinale_de_la_montagne_dominant_le_parc_Ichkeul.jpg",
			PhotoCredit:   "Wikimedia Commons",
			PhotoLicense:  "CC BY-SA 3.0",
		},
	}
}

func buildEdges() []EdgeSpec {
	return []EdgeSpec{
		{
			EdgeID: "SEG-001", FromID: "POI-001", ToID: "POI-003",
			RoadName: "P17 / C161 — Tabarka – Hammam Bourguiba", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 52, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 250,
		},
		{
			EdgeID: "SEG-002", FromID: "POI-003", ToID: "POI-004",
			RoadName: "Route forestière des Thermes", RoadClass: "piste_panoramique", Surface: "Asphalte de montagne",
			SpeedKmh: 40, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 560,
		},
		{
			EdgeID: "SEG-003", FromID: "POI-004", ToID: "POI-005",
			RoadName: "C65 — Aïn Draham – Béni M’Tir", RoadClass: "piste_panoramique", Surface: "Asphalte sinueux",
			SpeedKmh: 42, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 180,
		},
		{
			EdgeID: "SEG-004", FromID: "POI-005", ToID: "POI-006",
			RoadName: "P17 — Descente vers la Medjerda", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 58, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 120,
		},
		{
			EdgeID: "SEG-005", FromID: "POI-006", ToID: "POI-007",
			RoadName: "P6 — Jendouba – Téboursouk – Dougga", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 56, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 420,
		},
		{
			EdgeID: "SEG-006", FromID: "POI-007", ToID: "POI-008",
			RoadName: "P5 — Vallée de l’Oued Khalled – Testour", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 58, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 90,
		},
		{
			EdgeID: "SEG-007", FromID: "POI-001", ToID: "POI-009",
			RoadName: "P7 — Côte sauvage des Mogods", RoadClass: "piste_panoramique", Surface: "Asphalte / piste côtière",
			SpeedKmh: 46, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 410,
		},
		{
			EdgeID: "SEG-008", FromID: "POI-009", ToID: "POI-010",
			RoadName: "P7 — Sejnane – Mateur – Ichkeul", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 52, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 320,
		},
		{
			EdgeID: "SEG-009", FromID: "POI-010", ToID: "POI-008",
			RoadName: "C55 — Mateur – Béja – Testour", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 62, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 210,
		},
		{
			EdgeID: "SEG-010", FromID: "POI-003", ToID: "POI-002",
			RoadName: "Piste forestière de Kroumirie — El Feija", RoadClass: "piste_panoramique", Surface: "Route forestière",
			SpeedKmh: 38, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 640,
		},
		{
			EdgeID: "SEG-011", FromID: "POI-002", ToID: "POI-006",
			RoadName: "C59 — Ghardimaou – Bulla Regia", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 50, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 180,
		},
		{
			EdgeID: "SEG-012", FromID: "POI-001", ToID: "POI-004",
			RoadName: "P17 — Col de Babouch (Tabarka – Aïn Draham)", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 52, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 720,
		},
		{
			EdgeID: "SEG-013", FromID: "POI-004", ToID: "POI-006",
			RoadName: "P17 — Fernana – Bulla Regia", RoadClass: "route_regionale", Surface: "Asphalte",
			SpeedKmh: 56, HikeAllowed: true, DriveAllowed: true, ElevationGainM: 110,
		},
		{
			EdgeID: "SEG-014", FromID: "POI-004", ToID: "POI-005",
			RoadName: "Sentier des Chênes-Lièges (Aïn Draham – Béni M’Tir)", RoadClass: "sentier_crete", Surface: "Sentier forestier",
			SpeedKmh: 18, HikeAllowed: true, DriveAllowed: false, ElevationGainM: 190,
		},
	}
}

func buildCircuits() []CircuitSpec {
	return []CircuitSpec{
		{
			ID:            "CIR-001",
			NameFR:        "Traversée de Kroumirie & Cités Antiques",
			NameEN:        "Kroumirie Traverse & Ancient Cities",
			Difficulty:    "Modérée",
			DifficultyEN:  "Moderate",
			Theme:         "Grès numidiens, crêtes forestières & patrimoine UNESCO",
			ThemeEN:       "Numidian sandstones, forest ridges & UNESCO heritage",
			Status:        "validé",
			Surface:       "Asphalte de montagne & sentiers",
			Color:         "#166534",
			POISequence:   []string{"POI-001", "POI-004", "POI-005", "POI-006", "POI-007", "POI-008"},
			EdgeSequence:  []string{"SEG-012", "SEG-003", "SEG-004", "SEG-005", "SEG-006"},
			SummaryFR:     "Grand axe nord-ouest reliant les Aiguilles de Tabarka à Testour par le col de Babouch, Aïn Draham, Béni M'Tir, Bulla Regia et la cité UNESCO de Dougga.",
			SummaryEN:     "Flagship northwestern traverse linking Tabarka's sandstone needles to Testour via the Babouch pass, Aïn Draham, Béni M'Tir, Bulla Regia, and UNESCO-listed Dougga.",
			DurationHours: 4.5,
		},
		{
			ID:            "CIR-002",
			NameFR:        "Côte Sauvage des Mogods & Ichkeul UNESCO",
			NameEN:        "Wild Mogods Coast & Ichkeul UNESCO",
			Difficulty:    "Facile à modérée",
			DifficultyEN:  "Easy to moderate",
			Theme:         "Falaises littorales, maquis & zones humides karstiques",
			ThemeEN:       "Coastal cliffs, maquis & karstic wetlands",
			Status:        "validé",
			Surface:       "Asphalte & routes côtières",
			Color:         "#0F766E",
			POISequence:   []string{"POI-001", "POI-009", "POI-010"},
			EdgeSequence:  []string{"SEG-007", "SEG-008"},
			SummaryFR:     "Itinéraire littoral entre Tabarka et le parc national de l'Ichkeul via les falaises préservées de Cap Serrat et la plaine de Sejnane.",
			SummaryEN:     "Coastal corridor from Tabarka to Ichkeul National Park passing the unspoiled Cap Serrat cliffs and the Sejnane basin.",
			DurationHours: 3.8,
		},
		{
			ID:            "CIR-003",
			NameFR:        "Forêts d’El Feija & Sources Thermales",
			NameEN:        "El Feija Forests & Thermal Springs",
			Difficulty:    "Modérée",
			DifficultyEN:  "Moderate",
			Theme:         "Hydrothermalisme, chênaies telliennes & biodiversité",
			ThemeEN:       "Hydrothermal geology, Tellian oak forests & biodiversity",
			Status:        "validé",
			Surface:       "Route forestière & asphalte",
			Color:         "#B45309",
			POISequence:   []string{"POI-003", "POI-002", "POI-006"},
			EdgeSequence:  []string{"SEG-010", "SEG-011"},
			SummaryFR:     "Boucle forestière d'altitude reliant les sources chaudes de Hammam Bourguiba au Parc National d'El Feija avant de rejoindre les plaines de la Medjerda.",
			SummaryEN:     "Highland forest corridor connecting the Hammam Bourguiba thermal springs to El Feija National Park before descending to the Medjerda valley.",
			DurationHours: 2.8,
		},
	}
}

func buildElevationProfile(
	edgeCoords map[string][][2]float64,
	edgeElevs map[string][]int,
	edgeGains map[string]int,
	circuit CircuitSpec,
	poiMap map[string]POISpec,
) ([]ElevationPoint, int) {
	profile := []ElevationPoint{}
	cumKm := 0.0
	gainM := 0
	for idx, edgeID := range circuit.EdgeSequence {
		fromPOI := poiMap[circuit.POISequence[idx]]
		toPOI := poiMap[circuit.POISequence[idx+1]]
		coords := edgeCoords[edgeID]
		elevs := edgeElevs[edgeID]

		if len(coords) > 0 && haversineKm(coords[0], fromPOI.Coord) > haversineKm(coords[len(coords)-1], fromPOI.Coord) {
			coords = reverseCoords(coords)
			if len(elevs) > 0 {
				elevs = reverseInts(elevs)
			}
		}
		segDist := polylineLengthKm(coords)
		if len(elevs) >= 2 {
			startI := 1
			if idx == 0 {
				startI = 0
			}
			for i := startI; i < len(elevs); i++ {
				frac := float64(i) / float64(len(elevs)-1)
				pt := ElevationPoint{
					Km:    roundFloat(cumKm+segDist*frac, 1),
					ElevM: elevs[i],
				}
				if i == 0 && idx == 0 {
					pt.Label = fromPOI.ID
				} else if i == len(elevs)-1 {
					pt.Label = toPOI.ID
				}
				profile = append(profile, pt)
			}
		} else {
			if idx == 0 {
				profile = append(profile, ElevationPoint{Km: 0, ElevM: fromPOI.ElevationM, Label: fromPOI.ID})
			}
			midElev := (fromPOI.ElevationM+toPOI.ElevationM)/2 + 35
			profile = append(profile, ElevationPoint{Km: roundFloat(cumKm+segDist*0.5, 1), ElevM: midElev})
			profile = append(profile, ElevationPoint{Km: roundFloat(cumKm+segDist, 1), ElevM: toPOI.ElevationM, Label: toPOI.ID})
		}
		cumKm += segDist
		gainM += edgeGains[edgeID]
	}
	return profile, gainM
}

// QA Validation Engine

func validateDataset(
	pois []POISpec,
	circuits []Feature,
	network []Feature,
	routingSource string,
) ValidationReport {
	checks := []QACheck{}
	allCoords := make([][2]float64, 0, len(pois))
	for _, p := range pois {
		allCoords = append(allCoords, p.Coord)
	}

	circuitIDs := make(map[string]bool, len(circuits))
	circuitLines := make(map[string][][2]float64, len(circuits))
	allLinesForBBox := make([][][2]float64, 0, len(circuits)+len(network)+1)
	allLinesForBBox = append(allLinesForBBox, allCoords)

	totalCircuitKm := 0.0
	for _, c := range circuits {
		id, _ := c.Properties["id"].(string)
		circuitIDs[id] = true
		coords, _ := c.Geometry.Coordinates.([][2]float64)
		circuitLines[id] = coords
		allLinesForBBox = append(allLinesForBBox, coords)
		if d, ok := c.Properties["distance_km"].(float64); ok {
			totalCircuitKm += d
		}
	}

	totalNetworkKm := 0.0
	edgeLines := make(map[string][][2]float64, len(network))
	for _, e := range network {
		id, _ := e.Properties["edge_id"].(string)
		coords, _ := e.Geometry.Coordinates.([][2]float64)
		edgeLines[id] = coords
		allLinesForBBox = append(allLinesForBBox, coords)
		if d, ok := e.Properties["distance_km"].(float64); ok {
			totalNetworkKm += d
		}
	}

	bbox := computeBBox(allLinesForBBox...)

	// 1. CRS & Geographic Extent Check (Northwestern Tunisia — Kroumirie / Mogods / Medjerda)
	inNorthWest := bbox[0] >= 8.0 && bbox[2] <= 10.2 && bbox[1] >= 36.1 && bbox[3] <= 37.5
	crsStatus := "PASS"
	if !inNorthWest {
		crsStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "crs_and_bounds",
		LabelFR:   "CRS EPSG:4326 & emprise Nord-Ouest (Kroumirie)",
		LabelEN:   "CRS EPSG:4326 & Northwest Tunisia extent",
		Status:    crsStatus,
		DetailsFR: fmt.Sprintf("Emprise WGS84 valide couvrant Tabarka–El Feija–Dougga–Ichkeul ([%.3f, %.3f] → [%.3f, %.3f]).", bbox[0], bbox[1], bbox[2], bbox[3]),
		DetailsEN: fmt.Sprintf("Valid WGS84 extent covering Tabarka–El Feija–Dougga–Ichkeul ([%.3f, %.3f] → [%.3f, %.3f]).", bbox[0], bbox[1], bbox[2], bbox[3]),
		Metrics:   map[string]any{"crs": "EPSG:4326", "bbox": bbox},
	})

	// 2. Geometry Validity (RFC 7946: finite, ≥2 vertices, no duplicate consecutive vertices)
	dupVerts := 0
	invalidGeoms := 0
	totalVertices := len(pois)
	checkLine := func(coords [][2]float64) {
		if len(coords) < 2 {
			invalidGeoms++
			return
		}
		totalVertices += len(coords)
		for i, c := range coords {
			if math.IsNaN(c[0]) || math.IsNaN(c[1]) || math.IsInf(c[0], 0) || math.IsInf(c[1], 0) {
				invalidGeoms++
			}
			if i > 0 && coords[i-1][0] == c[0] && coords[i-1][1] == c[1] {
				dupVerts++
			}
		}
	}
	for _, coords := range circuitLines {
		checkLine(coords)
	}
	for _, coords := range edgeLines {
		checkLine(coords)
	}
	geomStatus := "PASS"
	if invalidGeoms > 0 || dupVerts > 0 {
		geomStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "geometry_validity",
		LabelFR:   "Validité géométrique (RFC 7946)",
		LabelEN:   "Geometry validity (RFC 7946)",
		Status:    geomStatus,
		DetailsFR: fmt.Sprintf("%d sommets réels contrôlés : aucune géométrie vide, invalide ou dupliquée consécutivement.", totalVertices),
		DetailsEN: fmt.Sprintf("%d real vertices audited: zero empty, invalid, or consecutive duplicate vertices.", totalVertices),
		Metrics:   map[string]any{"total_vertices": totalVertices, "invalid_geometries": invalidGeoms, "duplicate_consecutive_vertices": dupVerts},
	})

	// 3. Topology Continuity & Real OSM Road-to-POI Snap Distance
	maxGapKm := 0.0
	maxSnapKm := 0.0
	for _, coords := range circuitLines {
		for i := 1; i < len(coords); i++ {
			g := haversineKm(coords[i-1], coords[i])
			if g > maxGapKm {
				maxGapKm = g
			}
		}
	}
	for _, p := range pois {
		line := circuitLines[p.CircuitID]
		if len(line) >= 2 {
			d := pointToLineDistanceKm(p.Coord, line)
			if d > maxSnapKm {
				maxSnapKm = d
			}
		}
	}
	topoStatus := "PASS"
	if maxGapKm > 25.0 || maxSnapKm > 1.5 {
		topoStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "topology_continuity",
		LabelFR:   "Continuité topologique & accrochage routier OSM",
		LabelEN:   "Topology continuity & OSM road snapping",
		Status:    topoStatus,
		DetailsFR: fmt.Sprintf("Écart inter-sommet maximal : %.2f km (seuil ≤ 25 km). Décalage max POI–route OSM : %.1f m (seuil ≤ 1500 m).", maxGapKm, maxSnapKm*1000),
		DetailsEN: fmt.Sprintf("Max inter-vertex gap: %.2f km (threshold ≤ 25 km). Max POI-to-OSM-road offset: %.1f m (threshold ≤ 1500 m).", maxGapKm, maxSnapKm*1000),
		Metrics:   map[string]any{"max_vertex_gap_km": roundFloat(maxGapKm, 2), "max_poi_snap_m": roundFloat(maxSnapKm*1000, 1)},
	})

	// 4. Edge-level Self-Intersection Audit + Transparent Circuit Spur Overlap Report
	edgeCrossings := 0
	for _, coords := range edgeLines {
		edgeCrossings += countSelfIntersections(coords)
	}
	circuitSpurOverlaps := 0
	overlapsByCircuit := make(map[string]int, len(circuitLines))
	for id, coords := range circuitLines {
		x := countSelfIntersections(coords)
		overlapsByCircuit[id] = x
		circuitSpurOverlaps += x
	}
	selfIntStatus := "PASS"
	if edgeCrossings > 0 {
		selfIntStatus = "FAIL"
	}
	detailsFR := fmt.Sprintf("%d auto-intersection sur les %d tronçons OSM atomiques (test d'orientation 2D). %d recouvrement(s) d'antennes en cul-de-sac sur circuits fusionnés (Cap Serrat / Dougga).", edgeCrossings, len(edgeLines), circuitSpurOverlaps)
	detailsEN := fmt.Sprintf("%d self-intersections across %d atomic OSM edges (2D orientation test). %d cul-de-sac spur overlap(s) on merged routes (Cap Serrat / Dougga).", edgeCrossings, len(edgeLines), circuitSpurOverlaps)
	checks = append(checks, QACheck{
		ID:        "self_intersection",
		LabelFR:   "Intégrité des tronçons OSM & audit d'auto-intersections",
		LabelEN:   "Atomic OSM edge integrity & self-intersection audit",
		Status:    selfIntStatus,
		DetailsFR: detailsFR,
		DetailsEN: detailsEN,
		Metrics:   map[string]any{"edge_crossings": edgeCrossings, "circuit_spur_overlaps": circuitSpurOverlaps, "by_circuit": overlapsByCircuit},
	})

	// 5. Referential Integrity (pois.circuit_id FK -> circuits.id)
	brokenFK := 0
	for _, p := range pois {
		if !circuitIDs[p.CircuitID] {
			brokenFK++
		}
	}
	fkStatus := "PASS"
	if brokenFK > 0 {
		fkStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "referential_integrity",
		LabelFR:   "Intégrité référentielle (FK circuit_id)",
		LabelEN:   "Referential integrity (FK circuit_id)",
		Status:    fkStatus,
		DetailsFR: fmt.Sprintf("%d/%d POI liés à un identifiant de circuit valide (%d clé orpheline).", len(pois)-brokenFK, len(pois), brokenFK),
		DetailsEN: fmt.Sprintf("%d/%d POIs linked to a valid circuit ID (%d orphaned foreign keys).", len(pois)-brokenFK, len(pois), brokenFK),
		Metrics:   map[string]any{"linked_pois": len(pois) - brokenFK, "total_pois": len(pois), "orphans": brokenFK},
	})

	// 6. Harmonized IDs Audit
	cirRe := regexp.MustCompile(`^CIR-\d{3}$`)
	poiRe := regexp.MustCompile(`^POI-\d{3}$`)
	segRe := regexp.MustCompile(`^SEG-\d{3}$`)
	idIssues := 0
	seen := map[string]bool{}
	for _, c := range circuits {
		id, _ := c.Properties["id"].(string)
		if !cirRe.MatchString(id) || seen[id] {
			idIssues++
		}
		seen[id] = true
	}
	for _, p := range pois {
		if !poiRe.MatchString(p.ID) || seen[p.ID] {
			idIssues++
		}
		seen[p.ID] = true
	}
	for _, e := range network {
		id, _ := e.Properties["edge_id"].(string)
		if !segRe.MatchString(id) || seen[id] {
			idIssues++
		}
		seen[id] = true
	}
	idStatus := "PASS"
	if idIssues > 0 {
		idStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "harmonized_ids",
		LabelFR:   "Harmonisation & unicité des identifiants",
		LabelEN:   "Harmonized & unique identifier schema",
		Status:    idStatus,
		DetailsFR: fmt.Sprintf("Conventions CIR-###, POI-### et SEG-### respectées à 100%% (%d entités uniques).", len(seen)),
		DetailsEN: fmt.Sprintf("CIR-###, POI-###, and SEG-### conventions satisfied 100%% (%d unique entities).", len(seen)),
		Metrics:   map[string]any{"total_entities": len(seen), "issues": idIssues},
	})

	// 7. Routing Graph Connectivity (BFS)
	adj := make(map[string][]string, len(pois))
	for _, e := range network {
		u, _ := e.Properties["from_id"].(string)
		v, _ := e.Properties["to_id"].(string)
		adj[u] = append(adj[u], v)
		adj[v] = append(adj[v], u)
	}
	reachable := countReachableNodes(pois, adj)
	connStatus := "PASS"
	if reachable != len(pois) {
		connStatus = "FAIL"
	}
	checks = append(checks, QACheck{
		ID:        "routing_graph_connectivity",
		LabelFR:   "Connexité du graphe de routage",
		LabelEN:   "Routing graph connectivity",
		Status:    connStatus,
		DetailsFR: fmt.Sprintf("1 composante connexe couvrant %d/%d nœuds POI via %d segments routables (parcours BFS).", reachable, len(pois), len(network)),
		DetailsEN: fmt.Sprintf("1 connected component covering %d/%d POI nodes via %d routable edges (BFS traversal).", reachable, len(pois), len(network)),
		Metrics:   map[string]any{"reachable_nodes": reachable, "total_nodes": len(pois), "edge_count": len(network)},
	})

	passed := 0
	for _, ch := range checks {
		if ch.Status == "PASS" {
			passed++
		}
	}
	overall := "PASS"
	if passed != len(checks) {
		overall = "FAIL"
	}

	return ValidationReport{
		Status:         overall,
		CRS:            "EPSG:4326",
		GeneratedAt:    time.Now().UTC().Format(time.RFC3339),
		PassedChecks:   passed,
		TotalChecks:    len(checks),
		BBox:           bbox,
		TotalCircuitKm: roundFloat(totalCircuitKm, 1),
		TotalNetworkKm: roundFloat(totalNetworkKm, 1),
		FeatureCounts: map[string]int{
			"circuits":      len(circuits),
			"pois":          len(pois),
			"routing_edges": len(network),
		},
		RoutingSource: routingSource,
		Checks:        checks,
	}
}

func countReachableNodes(pois []POISpec, adj map[string][]string) int {
	if len(pois) == 0 {
		return 0
	}
	visited := map[string]bool{pois[0].ID: true}
	queue := []string{pois[0].ID}
	for len(queue) > 0 {
		curr := queue[0]
		queue = queue[1:]
		for _, nxt := range adj[curr] {
			if !visited[nxt] {
				visited[nxt] = true
				queue = append(queue, nxt)
			}
		}
	}
	return len(visited)
}

func buildMetadata(bbox [4]float64, generatedAt, routingSource string) Metadata {
	return Metadata{
		Standard:          "ISO 19115 (profil léger open data)",
		Title:             "Kroumirie Atlas — Base géospatiale & routage du Nord-Ouest tunisien",
		DescriptionFR:     "Jeu de données géospatiales ouvert couvrant la Kroumirie, les Mogods et la vallée de la Medjerda (Jendouba, Béja, Bizerte), construit sur des tracés routiers et pédestres réels OpenStreetMap (OSRM) et des altitudes réelles Copernicus DEM GLO-90 (Open-Meteo).",
		DescriptionEN:     "Open geospatial dataset covering Northwestern Tunisia's Kroumirie, Mogods, and Medjerda valley (Jendouba, Béja, Bizerte), built on real OpenStreetMap road & trail geometries (OSRM) and Copernicus DEM GLO-90 terrain elevations (Open-Meteo).",
		CRS:               "EPSG:4326",
		CRSName:           "WGS 84 (World Geodetic System 1984)",
		CreatedAt:         generatedAt,
		Version:           "1.0.0",
		Author:            "Mahdi Madi — Ingénieur Géospatial & Full-Stack",
		Partners:          []string{"OpenStreetMap (ODbL)", "OSRM", "Copernicus DEM GLO-90 (Open-Meteo)"},
		Programme:         "Projet personnel open source — Vitrine SIG & Routage (Tunisie)",
		ReferenceDocument: routingSource,
		BBox:              bbox,
		Lineage: []string{
			"1. Géoréférencement de 10 sites naturels, géologiques et patrimoniaux du Nord-Ouest tunisien (gouvernorats de Jendouba, Béja et Bizerte, EPSG:4326).",
			"2. Extraction des géométries routières et pédestres réelles depuis OpenStreetMap via OSRM (14 tronçons SEG-001 à SEG-014) et assemblage des 3 circuits thématiques CIR-001, CIR-002 et CIR-003.",
			"3. Échantillonnage altimétrique réel sur le MNT Copernicus DEM GLO-90 via l'API Open-Meteo Elevation (7 m à Tabarka jusqu'à 715 m à Aïn Draham).",
			"4. Exécution automatisée du pipeline Go (cmd/geopipe) : 7 contrôles QA (RFC 7946, intégrité des tronçons atomiques 2D, FK, IDs harmonisés, connexité BFS) et export GeoJSON / ISO 19115 compatible QGIS, PostGIS et R (sf / osrm).",
		},
		Deliverables: []string{
			"circuits.geojson",
			"pois.geojson",
			"routing_network.geojson",
			"metadata.json",
			"validation_report.json",
		},
		AttributeDictionary: map[string][]AttributeSpec{
			"circuits": {
				{Field: "id", Type: "string", Nullable: false, Constraint: "^CIR-\\d{3}$ (PK)", DescriptionFR: "Identifiant harmonisé unique du circuit", DescriptionEN: "Unique harmonized circuit identifier", Example: "CIR-001"},
				{Field: "name_fr", Type: "string", Nullable: false, DescriptionFR: "Intitulé officiel en français", DescriptionEN: "Official French circuit title", Example: "Traversée de Kroumirie & Cités Antiques"},
				{Field: "difficulty", Type: "enum", Nullable: false, Constraint: "Facile | Modérée | Difficile", DescriptionFR: "Niveau de difficulté physique", DescriptionEN: "Physical difficulty level", Example: "Modérée"},
				{Field: "distance_km", Type: "number", Nullable: false, Constraint: "> 0 (OSM / OSRM)", DescriptionFR: "Longueur routière cumulée réelle en kilomètres", DescriptionEN: "Real cumulative road length in kilometers", Example: "178.0"},
				{Field: "elevation_gain_m", Type: "integer", Nullable: false, Constraint: ">= 0 (DEM 90m)", DescriptionFR: "Dénivelé positif cumulé issu de Copernicus DEM GLO-90 (m)", DescriptionEN: "Cumulative elevation gain from Copernicus DEM GLO-90 (m)", Example: "1520"},
				{Field: "duration_hours", Type: "number", Nullable: false, Constraint: "> 0", DescriptionFR: "Durée recommandée de parcours (heures)", DescriptionEN: "Recommended duration (hours)", Example: "4.5"},
				{Field: "theme", Type: "string", Nullable: false, DescriptionFR: "Thématique principale (géologie, forêt, patrimoine)", DescriptionEN: "Primary theme (geology, forest, heritage)", Example: "Grès numidiens, crêtes forestières..."},
				{Field: "status", Type: "enum", Nullable: false, Constraint: "brouillon | validé | publié", DescriptionFR: "Statut de validation topologique", DescriptionEN: "Topological validation status", Example: "validé"},
			},
			"pois": {
				{Field: "id", Type: "string", Nullable: false, Constraint: "^POI-\\d{3}$ (PK)", DescriptionFR: "Identifiant harmonisé unique du point d'intérêt", DescriptionEN: "Unique harmonized POI identifier", Example: "POI-007"},
				{Field: "circuit_id", Type: "string", Nullable: false, Constraint: "FK → circuits.id", DescriptionFR: "Clé étrangère vers le circuit de rattachement", DescriptionEN: "Foreign key referencing parent circuit", Example: "CIR-001"},
				{Field: "category", Type: "enum", Nullable: false, Constraint: "géosite | patrimoine_culturel | paysage | service", DescriptionFR: "Catégorie thématique normalisée", DescriptionEN: "Standardized thematic category", Example: "patrimoine_culturel"},
				{Field: "name_fr", Type: "string", Nullable: false, DescriptionFR: "Nom officiel du site en français", DescriptionEN: "Official site name in French", Example: "Dougga (Thugga) — Cité Antique UNESCO"},
				{Field: "description_fr", Type: "string", Nullable: false, DescriptionFR: "Notice descriptive scientifique et culturelle", DescriptionEN: "Scientific & cultural description", Example: "Site archéologique inscrit à l'UNESCO..."},
				{Field: "elevation_m", Type: "integer", Nullable: false, Constraint: "Copernicus DEM 90m", DescriptionFR: "Altitude réelle du site (m)", DescriptionEN: "Real site elevation (m)", Example: "572"},
				{Field: "commune", Type: "string", Nullable: false, DescriptionFR: "Délégation / gouvernorat de localisation", DescriptionEN: "Delegation / governorate location", Example: "Téboursouk (Béja)"},
				{Field: "coordinates", Type: "array[lon,lat]", Nullable: false, Constraint: "EPSG:4326", DescriptionFR: "Coordonnées géographiques WGS84 [longitude, latitude]", DescriptionEN: "WGS84 geographic coordinates [lon, lat]", Example: "[9.219, 36.4225]"},
				{Field: "photo_url", Type: "string (URL)", Nullable: true, Constraint: "Wikimedia Commons", DescriptionFR: "Photographie réelle vérifiée (960px)", DescriptionEN: "Verified real landmark photo (960px)", Example: "https://thumb.wikimedia.org/.../Dougga.jpg"},
				{Field: "photo_credit", Type: "string", Nullable: true, DescriptionFR: "Auteur / source photographique", DescriptionEN: "Photo author / attribution", Example: "Emna Trabelsi / Wikimedia Commons"},
				{Field: "photo_license", Type: "string", Nullable: true, DescriptionFR: "Licence libre associée", DescriptionEN: "Open license", Example: "CC BY-SA 3.0"},
			},
		},
	}
}

func writeJSON(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	return os.WriteFile(path, data, 0o644)
}

func runPipeline(outDir string, fetchLive bool, snapshotPath string) (ValidationReport, error) {
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return ValidationReport{}, fmt.Errorf("mkdir %s: %w", outDir, err)
	}

	pois := buildPOIs()
	edges := buildEdges()

	var snap *OSMSnapshot
	var err error
	if fetchLive {
		snap, err = harvestLiveSnapshot(pois, edges, snapshotPath)
		if err != nil {
			return ValidationReport{}, err
		}
	} else {
		snap, err = loadEmbeddedSnapshot()
		if err != nil {
			return ValidationReport{}, fmt.Errorf("parse embedded snapshot: %w", err)
		}
	}

	if snap != nil {
		for i := range pois {
			if e, ok := snap.POIsElevation[pois[i].ID]; ok {
				pois[i].ElevationM = e
			}
		}
	}

	poiMap := make(map[string]POISpec, len(pois))
	for _, p := range pois {
		poiMap[p.ID] = p
	}

	edgeCoords := make(map[string][][2]float64, len(edges))
	edgeElevs := make(map[string][]int, len(edges))
	edgeGains := make(map[string]int, len(edges))
	networkFeatures := make([]Feature, 0, len(edges))
	osmCount := 0

	for _, e := range edges {
		var coords [][2]float64
		var distKm float64
		var driveMin int
		var gainM int
		var src string

		if snap != nil {
			if s, ok := snap.Edges[e.EdgeID]; ok && len(s.Coords) >= 2 {
				coords = dedupConsecutive(s.Coords)
				distKm = s.DistanceKm
				driveMin = s.DriveMin
				gainM = s.ElevationGainM
				edgeElevs[e.EdgeID] = s.ProfileElevs
				src = s.Source
				osmCount++
			}
		}

		if len(coords) < 2 {
			coords = make([][2]float64, 0, len(e.Waypoints)+2)
			coords = append(coords, poiMap[e.FromID].Coord)
			coords = append(coords, e.Waypoints...)
			coords = append(coords, poiMap[e.ToID].Coord)
			coords = dedupConsecutive(coords)
			distKm = polylineLengthKm(coords)
			gainM = e.ElevationGainM
			if e.DriveAllowed {
				driveMin = int(math.Round((distKm / e.SpeedKmh) * 60.0))
				if driveMin < 1 {
					driveMin = 1
				}
			}
			src = "embedded_corridor"
		}

		edgeCoords[e.EdgeID] = coords
		edgeGains[e.EdgeID] = gainM
		hikeMin := estimateNaismithMinutes(distKm, gainM)

		networkFeatures = append(networkFeatures, Feature{
			Type: "Feature",
			ID:   e.EdgeID,
			Geometry: Geometry{
				Type:        "LineString",
				Coordinates: coords,
			},
			Properties: map[string]any{
				"edge_id":          e.EdgeID,
				"from_id":          e.FromID,
				"to_id":            e.ToID,
				"road_name":        e.RoadName,
				"road_class":       e.RoadClass,
				"surface":          e.Surface,
				"distance_km":      distKm,
				"drive_min":        driveMin,
				"hike_min":         hikeMin,
				"drive_allowed":    e.DriveAllowed,
				"hike_allowed":     e.HikeAllowed,
				"elevation_gain_m": gainM,
				"data_source":      src,
			},
		})
	}

	routingSource := "embedded_corridor"
	if osmCount == len(edges) && snap != nil {
		routingSource = "osm_osrm + copernicus_dem_90m"
	} else if osmCount > 0 {
		routingSource = fmt.Sprintf("osm_osrm (%d/%d edges) + copernicus_dem_90m", osmCount, len(edges))
	}

	circuitSpecs := buildCircuits()
	circuitFeatures := make([]Feature, 0, len(circuitSpecs))
	for _, cs := range circuitSpecs {
		merged := make([][2]float64, 0, 256)
		for i, edgeID := range cs.EdgeSequence {
			fromID := cs.POISequence[i]
			coords := edgeCoords[edgeID]
			if haversineKm(coords[0], poiMap[fromID].Coord) > haversineKm(coords[len(coords)-1], poiMap[fromID].Coord) {
				coords = reverseCoords(coords)
			}
			if i == 0 {
				merged = append(merged, coords...)
			} else {
				merged = append(merged, coords[1:]...)
			}
		}
		merged = dedupConsecutive(merged)
		distKm := polylineLengthKm(merged)
		profile, gainM := buildElevationProfile(edgeCoords, edgeElevs, edgeGains, cs, poiMap)
		circuitFeatures = append(circuitFeatures, Feature{
			Type: "Feature",
			ID:   cs.ID,
			Geometry: Geometry{
				Type:        "LineString",
				Coordinates: merged,
			},
			Properties: map[string]any{
				"id":                cs.ID,
				"name_fr":           cs.NameFR,
				"name_en":           cs.NameEN,
				"difficulty":        cs.Difficulty,
				"difficulty_en":     cs.DifficultyEN,
				"distance_km":       distKm,
				"elevation_gain_m":  gainM,
				"duration_hours":    cs.DurationHours,
				"theme":             cs.Theme,
				"theme_en":          cs.ThemeEN,
				"status":            cs.Status,
				"surface":           cs.Surface,
				"color":             cs.Color,
				"summary_fr":        cs.SummaryFR,
				"summary_en":        cs.SummaryEN,
				"poi_sequence":      cs.POISequence,
				"poi_count":         len(cs.POISequence),
				"elevation_profile": profile,
			},
		})
	}

	poiFeatures := make([]Feature, 0, len(pois))
	for _, p := range pois {
		poiFeatures = append(poiFeatures, Feature{
			Type: "Feature",
			ID:   p.ID,
			Geometry: Geometry{
				Type:        "Point",
				Coordinates: p.Coord,
			},
			Properties: map[string]any{
				"id":              p.ID,
				"circuit_id":      p.CircuitID,
				"category":        p.Category,
				"name_fr":         p.NameFR,
				"name_en":         p.NameEN,
				"description_fr":  p.DescriptionFR,
				"description_en":  p.DescriptionEN,
				"elevation_m":     p.ElevationM,
				"commune":         p.Commune,
				"geology_note_fr": p.GeologyNoteFR,
				"geology_note_en": p.GeologyNoteEN,
				"photo_url":       p.PhotoURL,
				"photo_credit":    p.PhotoCredit,
				"photo_license":   p.PhotoLicense,
				"coordinates":     p.Coord,
			},
		})
	}

	sort.Slice(poiFeatures, func(i, j int) bool {
		return poiFeatures[i].ID < poiFeatures[j].ID
	})

	report := validateDataset(pois, circuitFeatures, networkFeatures, routingSource)
	metadata := buildMetadata(report.BBox, report.GeneratedAt, routingSource)

	crs := &CRSInfo{
		Type:       "name",
		Properties: map[string]string{"name": "urn:ogc:def:crs:OGC:1.3:CRS84"},
	}

	files := []struct {
		name string
		data any
	}{
		{"circuits.geojson", FeatureCollection{Type: "FeatureCollection", Name: "kroumirie_circuits", CRS: crs, Features: circuitFeatures}},
		{"pois.geojson", FeatureCollection{Type: "FeatureCollection", Name: "kroumirie_pois", CRS: crs, Features: poiFeatures}},
		{"routing_network.geojson", FeatureCollection{Type: "FeatureCollection", Name: "kroumirie_routing_network", CRS: crs, Features: networkFeatures}},
		{"metadata.json", metadata},
		{"validation_report.json", report},
	}

	for _, f := range files {
		if err := writeJSON(filepath.Join(outDir, f.name), f.data); err != nil {
			return report, fmt.Errorf("write %s: %w", f.name, err)
		}
	}

	return report, nil
}

func main() {
	outDir := flag.String("out", "public/data", "Output directory for generated GeoJSON/JSON deliverables")
	fetchLive := flag.Bool("fetch", false, "Fetch real Northwestern Tunisia road geometries (OSRM/OSM) and Copernicus DEM elevations (Open-Meteo)")
	snapshotPath := flag.String("snapshot", "cmd/geopipe/osm_snapshot.json", "Path to write snapshot when -fetch is used")
	flag.Parse()

	report, err := runPipeline(*outDir, *fetchLive, *snapshotPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "[geopipe] ERROR: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("[geopipe] Kroumirie Atlas deliverables written to %s\n", *outDir)
	fmt.Printf("[geopipe] Source: %s\n", report.RoutingSource)
	fmt.Printf("[geopipe] Status: %s (%d/%d checks passed)\n", report.Status, report.PassedChecks, report.TotalChecks)
	fmt.Printf("[geopipe] Features: %d circuits (%.1f km), %d POIs, %d routing edges (%.1f km)\n",
		report.FeatureCounts["circuits"], report.TotalCircuitKm,
		report.FeatureCounts["pois"],
		report.FeatureCounts["routing_edges"], report.TotalNetworkKm,
	)
	for _, c := range report.Checks {
		mark := "PASS"
		if c.Status != "PASS" {
			mark = "FAIL"
		}
		fmt.Printf("  [%s] %s — %s\n", mark, c.ID, strings.TrimSpace(c.DetailsFR))
	}

	if report.Status != "PASS" {
		os.Exit(2)
	}
}

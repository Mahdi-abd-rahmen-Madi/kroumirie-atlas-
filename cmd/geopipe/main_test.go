package main

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"
)

func TestHaversineKm(t *testing.T) {
	// Tabarka to Dougga straight-line distance is ~72 km
	tabarka := [2]float64{8.7575, 36.9565}
	dougga := [2]float64{9.2190, 36.4225}
	d := haversineKm(tabarka, dougga)
	if d < 65 || d > 80 {
		t.Fatalf("expected ~72 km, got %.2f km", d)
	}
	if math.Abs(haversineKm(tabarka, tabarka)) > 1e-9 {
		t.Fatalf("expected 0 km for identical points")
	}
}

func TestCountSelfIntersections(t *testing.T) {
	clean := [][2]float64{{0, 0}, {1, 0}, {2, 1}, {3, 1}}
	if got := countSelfIntersections(clean); got != 0 {
		t.Fatalf("expected 0 crossings for clean line, got %d", got)
	}

	bowTie := [][2]float64{{0, 0}, {2, 2}, {2, 0}, {0, 2}}
	if got := countSelfIntersections(bowTie); got != 1 {
		t.Fatalf("expected 1 crossing for self-intersecting line, got %d", got)
	}
}

func TestValidateDatasetDetectsBrokenFK(t *testing.T) {
	pois := buildPOIs()
	pois[0].CircuitID = "CIR-999"

	circuits := []Feature{
		{
			Type: "Feature",
			ID:   "CIR-001",
			Geometry: Geometry{
				Type:        "LineString",
				Coordinates: [][2]float64{{8.7575, 36.9565}, {9.2190, 36.4225}},
			},
			Properties: map[string]any{"id": "CIR-001", "distance_km": 72.0},
		},
	}
	report := validateDataset(pois, circuits, nil, "test")
	if report.Status != "FAIL" {
		t.Fatalf("expected overall FAIL when FK is broken, got %s", report.Status)
	}
	foundFKFail := false
	for _, c := range report.Checks {
		if c.ID == "referential_integrity" && c.Status == "FAIL" {
			foundFKFail = true
		}
	}
	if !foundFKFail {
		t.Fatalf("expected referential_integrity check to FAIL")
	}
}

func TestCountReachableNodes(t *testing.T) {
	pois := []POISpec{{ID: "A"}, {ID: "B"}, {ID: "C"}}
	connected := map[string][]string{"A": {"B"}, "B": {"A", "C"}, "C": {"B"}}
	if got := countReachableNodes(pois, connected); got != 3 {
		t.Fatalf("expected 3 reachable nodes, got %d", got)
	}
	disconnected := map[string][]string{"A": {"B"}, "B": {"A"}}
	if got := countReachableNodes(pois, disconnected); got != 2 {
		t.Fatalf("expected 2 reachable nodes, got %d", got)
	}
}

func TestRunPipelineEndToEnd(t *testing.T) {
	dir := t.TempDir()
	report, err := runPipeline(dir, false, "")
	if err != nil {
		t.Fatalf("runPipeline failed: %v", err)
	}
	if report.Status != "PASS" {
		t.Fatalf("expected PASS status, got %s (%d/%d): %+v", report.Status, report.PassedChecks, report.TotalChecks, report.Checks)
	}
	if report.TotalChecks != 7 || report.PassedChecks != 7 {
		t.Fatalf("expected 7/7 checks passing, got %d/%d", report.PassedChecks, report.TotalChecks)
	}

	expectedFiles := []string{
		"circuits.geojson",
		"pois.geojson",
		"routing_network.geojson",
		"metadata.json",
		"validation_report.json",
	}
	for _, name := range expectedFiles {
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if err != nil {
			t.Fatalf("missing deliverable %s: %v", name, err)
		}
		var doc map[string]any
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatalf("invalid JSON in %s: %v", name, err)
		}
	}
}

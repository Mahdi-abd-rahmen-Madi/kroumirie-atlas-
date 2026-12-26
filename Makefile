.PHONY: data test dev build verify

data:
	go run ./cmd/geopipe -out public/data

test:
	go test -v ./cmd/geopipe/...
	npm test

dev:
	npm run dev

build: data
	npm run build

verify: test
	npm run typecheck
	npm run build

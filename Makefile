.PHONY: data test dev build verify

data:
	go run ./cmd/geopipe -out public/data

test:
	go test -v ./cmd/geopipe/...
	pnpm test

dev:
	pnpm run dev

build: data
	pnpm run build

verify: test
	pnpm run typecheck
	pnpm run build

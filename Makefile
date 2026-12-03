# Songloft — the browser prototype. The Tauri app shell (Rust, the tablet app, sync) comes later.

.PHONY: dev check lint fmt test help

## Run the prototype at http://localhost:5181 (with the dev server's fetch proxy).
dev:
	npm run dev

## TypeScript type-check and the unit tests (chords, parsing).
check:
	npx tsc --noEmit -p tsconfig.json
	npx tsc --noEmit -p tsconfig.node.json
	npx vitest run

test: check

## Prettier and ESLint. Fails on any warning.
lint:
	npx prettier --check .
	npx eslint . --max-warnings 0

## Format everything Prettier covers.
fmt:
	npx prettier --write .

## List the targets.
help:
	@awk '/^## /{d=substr($$0,4);next} /^[a-z-]+:/{if(d){sub(/:.*/,"");printf "  %-8s %s\n",$$0,d};d=""}' $(MAKEFILE_LIST)

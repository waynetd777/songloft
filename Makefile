# Songloft — the browser prototype (make dev) and the Tauri app: the Mac (make app) and an Android tablet (make android-tablet).

APP := src-tauri/target/release/bundle/macos/Songloft.app

# Signed with the identity named in signing.local (untracked: APPLE_SIGNING_IDENTITY := <name>), else ad hoc.
-include signing.local
SIGN_ID := $(APPLE_SIGNING_IDENTITY)
export APPLE_SIGNING_IDENTITY := $(if $(SIGN_ID),$(SIGN_ID),-)

# Release builds strip the builder's home directory out of the binary.
RELEASE_RUSTFLAGS := --remap-path-prefix=$(HOME)=/build --remap-path-scope=object
# macOS 27's linker sometimes writes a library dyld refuses, so rustc can't load a proc macro it has just
# built (E0463). Release builds link with Rust's own lld against the 26.5 SDK when it's there (as two-edged-sword).
LLD_DIR := $(shell rustc --print sysroot)/lib/rustlib/aarch64-apple-darwin/bin/gcc-ld
OLD_SDK := $(wildcard /Library/Developer/CommandLineTools/SDKs/MacOSX26*.sdk)
ifneq ($(OLD_SDK),)
RELEASE_RUSTFLAGS += -Clink-arg=-fuse-ld=lld -Clink-arg=-B$(LLD_DIR)
RELEASE_ENV := SDKROOT=$(lastword $(OLD_SDK))
endif

# The Android Kotlin ktlint checks (style in .editorconfig); generated/ is Tauri's, rewritten every build.
KOTLIN := "src-tauri/gen/android/**/*.kt" "src-tauri/gen/android/**/*.kts" "!src-tauri/gen/android/**/generated/**"

ANDROID_BUILD_TOOLS = $(lastword $(wildcard $(ANDROID_HOME)/build-tools/*))
ANDROID_RELEASE_APK = src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release-unsigned.apk

.PHONY: dev check lint fmt test help app-dev app install-app android-init android-tablet

## Run the prototype at http://localhost:5181 (with the dev server's fetch proxy).
dev:
	npm run dev

## Run the Mac app on the dev server (with the fetch proxy, until its routes are Rust commands).
app-dev:
	npm run tauri dev

## Build the Mac app (src-tauri/target/release/bundle/macos/Songloft.app).
app:
	$(RELEASE_ENV) RUSTFLAGS="$(RELEASE_RUSTFLAGS)" npm run tauri build

## Build and replace /Applications/Songloft.app.
install-app: app
	@pkill -x songloft 2>/dev/null || true
	@rm -rf /Applications/Songloft.app
	@ditto "$(APP)" /Applications/Songloft.app
	@echo "installed /Applications/Songloft.app"

## Make the Android project (src-tauri/gen/android) once, with Songloft's launcher icons.
android-init:
	npm run tauri android init
	cp -R src-tauri/icons/android/ src-tauri/gen/android/app/src/main/res/

## An optimised build on every Android device connected to adb (DEVICE=<serial> for one), signed with this
## Mac's Android debug key, which is fine for your own tablet.
android-tablet:
	rm -rf src-tauri/gen/android/app/src/main/assets
	npm run tauri android build -- --apk --target aarch64
	$(ANDROID_BUILD_TOOLS)/apksigner sign --ks $$HOME/.android/debug.keystore --ks-pass pass:android --key-pass pass:android \
	  --out src-tauri/target/songloft-tablet.apk $(ANDROID_RELEASE_APK)
	@for d in $(or $(DEVICE),$$(adb devices | awk 'NR>1 && $$2=="device" {print $$1}')); do \
	  echo "installing on $$d"; adb -s $$d install -r src-tauri/target/songloft-tablet.apk; done

## TypeScript type-check and the unit tests (chords, parsing).
check:
	npx tsc --noEmit -p tsconfig.json
	npx tsc --noEmit -p tsconfig.node.json
	npx vitest run

test: check

## rustfmt and clippy, ktlint, Prettier and ESLint. Fails on any warning. The pre-commit hook runs it.
lint:
	cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings
	@command -v ktlint >/dev/null || { echo "ktlint is needed for the Android Kotlin: brew install ktlint"; exit 1; }
	ktlint $(KOTLIN)
	npx prettier --check .
	npx eslint . --max-warnings 0

## Format everything Prettier and ktlint cover.
fmt:
	npx prettier --write .
	ktlint -F $(KOTLIN)

## List the targets.
help:
	@awk '/^## /{d=substr($$0,4);next} /^[a-z-]+:/{if(d){sub(/:.*/,"");printf "  %-15s %s\n",$$0,d};d=""}' $(MAKEFILE_LIST)

# Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
# SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

# Songloft — the browser prototype (make dev) and the Tauri app: the Mac (make app), Android (make android-tablet)
# and an iPhone or iPad (make ios-device). Phone and tablet releases: make ios-testflight, android-release, android-publish.

APP := src-tauri/target/release/bundle/macos/Songloft.app

# Signed with the identity named in signing.local (untracked: APPLE_SIGNING_IDENTITY = <name>; signing.local.example
# says how), else ad hoc. Releases need a Developer ID certificate and NOTARY_PROFILE there too (tools/notarize.py).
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

# Your own iPhone or iPad, with your Apple team (a free personal team works: the install lasts 7 days). The
# team ID never goes in the repo: give TEAM=, or keep it in the keychain item songloft-apple-team-id
# (security add-generic-password -a "$$USER" -s songloft-apple-team-id -w <team id>).
TEAM ?= $(or $(shell security find-generic-password -s songloft-apple-team-id -w 2>/dev/null),$(shell security find-generic-password -s tes-apple-team-id -w 2>/dev/null))
# Every iPhone and iPad plugged in or paired, unless DEVICE=<udid> says which.
IOS_DEVICES = $(or $(DEVICE),$(shell xcrun devicectl list devices 2>/dev/null | awk '/physical/ && /available|connected/ {for (i=1;i<=NF;i++) if ($$i ~ /^[0-9A-F]{8}-[0-9A-F]{16}$$/) print $$i}'))
IOS_PROJECT = src-tauri/gen/apple/songloft.xcodeproj

.PHONY: dev check lint fmt test help app-dev app dmg release install-app android-init android-tablet android-release android-publish ios-init ios-icons ios-device ios-testflight ios-register

## Run the prototype at http://localhost:5181 (with the dev server's fetch proxy).
dev:
	npm run dev

## Run the Mac app on the dev server (a debug build, with its own library, backups and pairings).
app-dev:
	npm run tauri dev

# Each release build bumps the version once the current one has a release (tools/bump_version.py:
# 1.0.4 → 1.0.5), so a released version is never built twice. The help tray's foot shows it.
## Bump the version (once the current one has a release) and build the Mac app (src-tauri/target/release/bundle/macos/Songloft.app).
app:
	@echo "version $$(python3 tools/bump_version.py)"
	$(RELEASE_ENV) RUSTFLAGS="$(RELEASE_RUSTFLAGS)" npm run tauri build
	@if [ -n "$(SIGN_ID)" ]; then \
	  codesign -dv --verbose=2 "$(APP)" 2>&1 | grep -Fx "Authority=$(SIGN_ID)" >/dev/null \
	    && echo "signed with $(SIGN_ID)" \
	    || { echo "WARNING: app is not signed with $(SIGN_ID)"; exit 1; }; \
	else echo "note: no signing.local, so the app is signed ad hoc"; fi

## Pack the built app into the release's disk image (src-tauri/target/release/bundle/dmg/Songloft.dmg), laid out like other Mac installers (tools/dmg/make_dmg.py),
## with the signed update package and latest.json the app's updater reads (tools/update_files.py; NOTES="…" is what's new).
dmg:
	@python3 tools/dmg/make_dmg.py
	@python3 tools/update_files.py --notes "$$NOTES"

## Publish a release: make release NOTES="What's new" bumps the version, builds the app and the disk image, commits the bump,
## pushes, creates the GitHub release and installs the app (not with INSTALL=0). Apple notarises the app and the disk image
## (tools/notarize.py); make app and install-app don't. DRY_RUN=1 prints the steps (tools/release.py).
release:
	@python3 tools/release.py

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

# Signed with this Mac's Android debug key, which is fine for your own tablet.
## Build and install on every Android device connected to adb (DEVICE=<serial> for one).
android-tablet:
	rm -rf src-tauri/gen/android/app/src/main/assets
	npm run tauri android build -- --apk --target aarch64
	$(ANDROID_BUILD_TOOLS)/apksigner sign --ks $$HOME/.android/debug.keystore --ks-pass pass:android --key-pass pass:android \
	  --out src-tauri/target/songloft-tablet.apk $(ANDROID_RELEASE_APK)
	@for d in $(or $(DEVICE),$$(adb devices | awk 'NR>1 && $$2=="device" {print $$1}')); do \
	  echo "installing on $$d"; adb -s $$d install -r src-tauri/target/songloft-tablet.apk; done

# The APK the website offers, signed with the release key: a keystore outside the repo (KEYSTORE, alias songloft)
# whose password is the keychain item songloft-android-keystore. Keep the keystore backed up: an update signed with
# any other key won't install over the app. A device with a build from android-tablet (the debug key) uninstalls it first.
KEYSTORE ?= $(HOME)/.tauri/songloft-android-release.jks
RELEASE_APK = src-tauri/target/Songloft.apk

## The website's APK (src-tauri/target/Songloft.apk), signed with the release key.
android-release:
	@test -f "$(KEYSTORE)" || (echo "No release keystore at $(KEYSTORE)"; exit 1)
	rm -rf src-tauri/gen/android/app/src/main/assets
	npm run tauri android build -- --apk --target aarch64
	$(ANDROID_BUILD_TOOLS)/zipalign -f -p 4 $(ANDROID_RELEASE_APK) src-tauri/target/aligned.apk
	SONGLOFT_KS_PASS="$$(security find-generic-password -s songloft-android-keystore -w)" $(ANDROID_BUILD_TOOLS)/apksigner sign \
	  --ks "$(KEYSTORE)" --ks-key-alias songloft --ks-pass env:SONGLOFT_KS_PASS --out $(RELEASE_APK) src-tauri/target/aligned.apk
	rm -f src-tauri/target/aligned.apk
	$(ANDROID_BUILD_TOOLS)/apksigner verify $(RELEASE_APK) && echo "wrote $(RELEASE_APK)"

# Never marked latest, so the desktop's download links (releases/latest) aren't moved.
## Upload the APK to the GitHub release tagged android (made the first time), which the website links to.
android-publish:
	@test -f $(RELEASE_APK) || (echo "No $(RELEASE_APK): make android-release first"; exit 1)
	gh release view android >/dev/null 2>&1 || gh release create android --title "Songloft for Android" --notes "The Android app. Download Songloft.apk on your phone or tablet and open it; Android asks once to allow installing apps from your browser." --latest=false
	gh release upload android $(RELEASE_APK) --clobber

## Make the iOS project (src-tauri/gen/apple) once, with Songloft's icons.
ios-init:
	npm run tauri ios init -- --ci </dev/null
	cp src-tauri/icons/ios/* src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/

## The iOS icons, from design/icon.png: full to the edges, as iOS rounds the corners itself (tools/ios_icon.py).
ios-icons:
	python3 tools/ios_icon.py
	rm -rf src-tauri/target/ios-icons && npm run tauri icon design/icon-ios.png -- -o src-tauri/target/ios-icons
	rm -rf src-tauri/icons/ios && mv src-tauri/target/ios-icons/ios src-tauri/icons/ios
	python3 tools/ios_icon.py finish
	cp src-tauri/icons/ios/* src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset/

## A release build on every iPhone and iPad paired with this Mac (TEAM=<team id>, DEVICE=<udid> for one).
ios-device:
	@test -n "$(TEAM)" || (echo "Give TEAM=<your Apple team id>, or keep it in the keychain item songloft-apple-team-id"; exit 1)
	@test -n "$(IOS_DEVICES)" || (echo "No iPhone or iPad found: plug it in, or give DEVICE=<udid> (xcrun devicectl list devices)"; exit 1)
	rm -rf src-tauri/gen/apple/assets
	APPLE_DEVELOPMENT_TEAM=$(TEAM) npm run tauri ios build -- --export-method debugging; s=$$?; \
	  git checkout -- $(IOS_PROJECT)/project.pbxproj 2>/dev/null; exit $$s
	rm -rf src-tauri/target/ipa && mkdir -p src-tauri/target/ipa && cd src-tauri/target/ipa && unzip -q ../../gen/apple/build/arm64/Songloft.ipa
	@for d in $(IOS_DEVICES); do echo "installing on $$d"; \
	  xcrun devicectl device install app --device $$d src-tauri/target/ipa/Payload/Songloft.app || exit 1; done

# TestFlight: an App Store build uploaded to App Store Connect, where the public TestFlight link (the website's)
# offers it once Apple's beta review passes. Needs the paid team (songloft-apple-team-id, else tes-apple-team-id)
# and signs with its Apple Distribution certificate (Xcode makes it, with the profile, through
# -allowProvisioningUpdates). Uploads with an App Store Connect API key: its .p8 in
# ~/.appstoreconnect/private_keys/AuthKey_<key id>.p8, the key and issuer ids in the keychain items asc-key-id and
# asc-issuer-id. Each upload needs a higher build number than the last: the date and time.
ASC_KEY ?= $(shell security find-generic-password -s asc-key-id -w 2>/dev/null)
ASC_ISSUER ?= $(shell security find-generic-password -s asc-issuer-id -w 2>/dev/null)
IOS_BUILD := $(shell date +%Y%m%d.%H%M)
IPA = src-tauri/gen/apple/build/arm64/Songloft.ipa

## An App Store build for iPhone and iPad, uploaded to TestFlight.
ios-testflight:
	@test -n "$(TEAM)" || (echo "Give TEAM=<your Apple team id>, or keep it in the keychain item songloft-apple-team-id"; exit 1)
	@test -n "$(ASC_KEY)" -a -n "$(ASC_ISSUER)" || (echo "Keep the App Store Connect API key's ids in the keychain items asc-key-id and asc-issuer-id"; exit 1)
	rm -rf src-tauri/gen/apple/assets
	@# The system rsync first: Xcode's export fails ("Copy failed") with Homebrew's rsync 3.x. Tauri rewrites the
	@# project, the export options and Info.plist for this build; they're put back afterwards.
	PATH="/usr/bin:$$PATH" APPLE_DEVELOPMENT_TEAM=$(TEAM) npm run tauri ios build -- --export-method app-store-connect \
	  --config '{"bundle":{"iOS":{"bundleVersion":"$(IOS_BUILD)"}}}'; s=$$?; \
	  git checkout -- $(IOS_PROJECT)/project.pbxproj src-tauri/gen/apple/ExportOptions.plist \
	    src-tauri/gen/apple/songloft_iOS/Info.plist 2>/dev/null; exit $$s
	xcrun altool --upload-app --type ios --file "$(IPA)" --apiKey $(ASC_KEY) --apiIssuer $(ASC_ISSUER)
	@echo "uploaded build $(IOS_BUILD): it shows in App Store Connect › TestFlight after Apple processes it"

# A free personal team's provisioning profile lists only devices Xcode has registered, and Tauri's build (for
# any iOS device) never registers one. This starts a build aimed at each device, which registers it and renews
# the profile, then stops at Tauri's step (expected).
## Add an iPhone or iPad to the team's profile, once for each new one (TEAM=<team id>, DEVICE=<udid>).
ios-register:
	@test -n "$(TEAM)" -a -n "$(IOS_DEVICES)" || (echo "Give TEAM=<team id> (or keep it in the keychain) and plug the device in, or give DEVICE=<udid>"; exit 1)
	-@for d in $(IOS_DEVICES); do echo "registering $$d"; \
	  xcodebuild -project $(IOS_PROJECT) -scheme songloft_iOS -destination "id=$$d" \
	    -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM=$(TEAM) CODE_SIGN_STYLE=Automatic build >/dev/null 2>&1; done
	-@git checkout -- $(IOS_PROJECT)/project.pbxproj 2>/dev/null

## TypeScript type-check and the unit tests (tests/).
check:
	npx tsc --noEmit -p tsconfig.json
	npx tsc --noEmit -p tsconfig.node.json
	npx vitest run

test: check

## rustfmt and clippy, ktlint, Prettier, ESLint, ruff and SwiftLint. Fails on any warning. The pre-commit hook runs it.
lint:
	node tools/tauri-versions.mjs
	cd src-tauri && cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings
	@command -v ktlint >/dev/null || { echo "ktlint is needed for the Android Kotlin: brew install ktlint"; exit 1; }
	ktlint $(KOTLIN)
	npx prettier --check .
	npx eslint . --max-warnings 0
	ruff check tools && ruff format --check tools
	swiftlint lint --strict --quiet

## Format everything rustfmt, Prettier, ruff and ktlint cover.
fmt:
	cd src-tauri && cargo fmt --all
	ruff check --fix tools && ruff format tools
	npx prettier --write .
	ktlint -F $(KOTLIN)

## List the targets.
help:
	@awk '/^## /{d=substr($$0,4);next} /^[a-z-]+:/{if(d){sub(/:.*/,"");printf "  %-15s %s\n",$$0,d};d=""}' $(MAKEFILE_LIST)

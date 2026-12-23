#!/usr/bin/env bash
set -euo pipefail

# Buildkite secrets are injected by the pipeline step. This fallback also
# supports running on a Buildkite agent without YAML secret injection.
load_secret() {
  local key="$1"
  if [[ -z "${!key:-}" ]]; then
    if command -v buildkite-agent >/dev/null 2>&1 && [[ -n "${BUILDKITE:-}" ]]; then
      printf -v "$key" '%s' "$(buildkite-agent secret get "$key")"
      export "$key"
    fi
  fi
  if [[ -z "${!key:-}" ]]; then
    echo "Missing required signing secret: $key" >&2
    exit 1
  fi
}

load_secret ANDROID_KEYSTORE_BASE64
load_secret ANDROID_KEYSTORE_PASSWORD
load_secret ANDROID_KEY_ALIAS
load_secret ANDROID_KEY_PASSWORD

KEYSTORE="android/app/shopmore-upload-key.jks"
BUNDLE="android/app/build/outputs/bundle/release/app-release.aab"
umask 077
cleanup() { rm -f "$KEYSTORE"; }
trap cleanup EXIT

printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$KEYSTORE"
test -s "$KEYSTORE"

node scripts/configure-android-release-signing.js

(
  cd android
  ./gradlew --no-daemon bundleRelease
)

test -s "$BUNDLE"
unzip -t "$BUNDLE"
unzip -l "$BUNDLE" | grep -E 'base/manifest/AndroidManifest.xml|BundleConfig.pb'
jarsigner -verify -verbose "$BUNDLE" >/dev/null
echo "Verified: ShopMore release AAB is signed and structurally valid."

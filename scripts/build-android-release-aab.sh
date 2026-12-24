#!/usr/bin/env bash
set -euo pipefail

load_secret() {
  local key="$1"
  if [[ -z "${!key:-}" ]] && command -v buildkite-agent >/dev/null 2>&1 && [[ -n "${BUILDKITE:-}" ]]; then
    printf -v "$key" '%s' "$(buildkite-agent secret get "$key")"
    export "$key"
  fi
}

KEYSTORE="android/app/shopmore-upload-key.jks"
BUNDLE="android/app/build/outputs/bundle/release/app-release.aab"
umask 077
cleanup() { rm -f "$KEYSTORE"; }
trap cleanup EXIT

# Android release workflows must never publish an unsigned bundle.
# Buildkite can retrieve missing values from its secret store; GitHub Actions
# must receive all four values from the configured environment secrets.
if [[ -n "${BUILDKITE:-}" || "${GITHUB_ACTIONS:-}" == "true" || -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  for key in ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_ALIAS ANDROID_KEY_PASSWORD; do
    load_secret "$key"
    if [[ -z "${!key:-}" ]]; then
      echo "Missing required signing secret: $key" >&2
      exit 1
    fi
  done
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$KEYSTORE"
  test -s "$KEYSTORE"
  node scripts/configure-android-release-signing.js
else
  echo "No signing secrets supplied outside Buildkite; generating an unsigned CI verification bundle."
fi

(
  cd android
  ./gradlew --no-daemon bundleRelease
)

test -s "$BUNDLE"
unzip -t "$BUNDLE"
unzip -l "$BUNDLE" | grep -E 'base/manifest/AndroidManifest.xml|BundleConfig.pb'
if [[ -n "${ANDROID_KEYSTORE_BASE64:-}" ]]; then
  jarsigner -verify -verbose "$BUNDLE" >/dev/null
  echo "Verified: ShopMore release AAB is signed and structurally valid."
else
  echo "Verified: ShopMore AAB archive is structurally valid but unsigned."
fi

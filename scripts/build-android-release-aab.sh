#!/usr/bin/env bash
set -euo pipefail

KEYSTORE="android/app/shopmore-upload-key.jks"
BUNDLE="android/app/build/outputs/bundle/release/app-release.aab"
umask 077
cleanup() { rm -f "$KEYSTORE"; }
trap cleanup EXIT

for key in ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_ALIAS ANDROID_KEY_PASSWORD; do
  if [[ -z "${!key:-}" ]]; then
    echo "Missing required Buildkite signing secret: $key" >&2
    exit 1
  fi
done

mkdir -p "$(dirname "$KEYSTORE")"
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
jarsigner -verify "$BUNDLE" >/dev/null
echo "Verified: ShopMore release AAB is signed and structurally valid."

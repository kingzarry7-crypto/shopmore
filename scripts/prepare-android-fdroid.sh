#!/usr/bin/env sh
set -eu

# Build the same local web bundle that will be packaged inside the APK.
npm run build:cloudflare

# Generate the native Capacitor Android project once, then keep it in source control.
if [ ! -d android ]; then
  npx cap add android
fi

npx cap sync android

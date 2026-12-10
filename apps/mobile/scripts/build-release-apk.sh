#!/usr/bin/env bash
# Builds a standalone Android release APK that talks to API_URL.
# Usage: scripts/build-release-apk.sh https://your-api.example.com
set -euo pipefail

API_URL="${1:-${API_URL:-}}"
if [[ ! "$API_URL" =~ ^https://[^/?#@]+/?$ ]]; then
  echo "API_URL must be an HTTPS origin, e.g. https://taskify-1-dun.vercel.app" >&2
  exit 1
fi
API_URL="${API_URL%/}"

MOBILE_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$MOBILE_DIR"

export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
export EXPO_PUBLIC_API_URL="$API_URL"
export NODE_ENV=production

# Keep .env in sync so release bundles and web exports use the same backend.
if [[ -f .env ]] && grep -q '^EXPO_PUBLIC_API_URL=' .env; then
  sed -i.bak "s#^EXPO_PUBLIC_API_URL=.*#EXPO_PUBLIC_API_URL=$API_URL#" .env && rm -f .env.bak
else
  echo "EXPO_PUBLIC_API_URL=$API_URL" >> .env
fi

npx expo prebuild --platform android --no-install

# Corporate TLS proxies (e.g. Zscaler) break Gradle downloads; trust their root CA when present.
TRUSTSTORE=""
cleanup() { [[ -n "$TRUSTSTORE" ]] && rm -rf "$(dirname "$TRUSTSTORE")"; }
trap cleanup EXIT
JAVA_OPTS_EXTRA=""
if [[ "$(uname)" == "Darwin" ]] && command -v keytool >/dev/null; then
  CA_PEM="$(keytool -exportcert -rfc -alias 'zscaler root ca' -keystore NONE -storetype KeychainStore -storepass '' 2>/dev/null || true)"
  if [[ "$CA_PEM" == *"BEGIN CERTIFICATE"* ]]; then
    TMP="$(mktemp -d)"
    TRUSTSTORE="$TMP/cacerts"
    cp "$(/usr/libexec/java_home)/lib/security/cacerts" "$TRUSTSTORE"
    chmod u+w "$TRUSTSTORE"
    printf '%s\n' "$CA_PEM" > "$TMP/zscaler.pem"
    keytool -importcert -noprompt -alias zscaler -file "$TMP/zscaler.pem" -keystore "$TRUSTSTORE" -storepass changeit >/dev/null
    JAVA_OPTS_EXTRA="-Djavax.net.ssl.trustStore=$TRUSTSTORE -Djavax.net.ssl.trustStorePassword=changeit"
    echo "Using a temporary truststore with the Zscaler root CA."
  fi
fi

(cd android && JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:-} $JAVA_OPTS_EXTRA" ./gradlew --no-daemon assembleRelease)

APK="$MOBILE_DIR/android/app/build/outputs/apk/release/app-release.apk"
echo "Standalone APK: $APK"
echo "Backend: $API_URL"
echo "Uses the generated debug signing key for testing only; not for store distribution."

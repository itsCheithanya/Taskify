.DEFAULT_GOAL := help

NPM ?= npm
ANDROID_API_URL ?= http://10.0.2.2:4000
PODMAN_HOST ?= unix:///var/run/docker.sock

.PHONY: help setup postgres-up postgres-stop database api mobile web demo-setup android android-apk mobile-api android-apk-release typecheck test

help:
	@printf '%s\n' \
		'make setup        Install dependencies and create missing .env files' \
		'make postgres-up  Start persistent local PostgreSQL through Podman socket' \
		'make postgres-stop Stop PostgreSQL without deleting its data' \
		'make database     Check PostgreSQL connection and initialize the schema' \
		'make demo-setup   Create or rotate demo credentials (stop the API first)' \
		'make api          Start the API' \
		'make mobile       Start Expo for a phone or emulator' \
		'make web          Start the browser preview' \
		'make android      Build and run the development app on an Android device' \
		'make android-apk  Build a development APK (requires the Expo server)' \
		'make mobile-api API_URL=https://...  Verify API and save mobile endpoint' \
		'make android-apk-release API_URL=https://...  Build standalone test APK' \
		'make typecheck    Check TypeScript' \
		'make test         Run the project tests'

setup:
	$(NPM) ci
	@test -f apps/api/.env || cp apps/api/.env.example apps/api/.env
	@test -f apps/mobile/.env || cp apps/mobile/.env.example apps/mobile/.env
	@printf '%s\n' 'Environment files preserved or created. Review them before starting the app.'
	@printf '%s\n' 'PostgreSQL is required. Set DATABASE_URL and POSTGRES_TEST_URL in apps/api/.env.'

database:
	cd apps/api && $(NPM) run db:check

postgres-up:
	DOCKER_HOST="$(PODMAN_HOST)" docker compose up -d --wait postgres

postgres-stop:
	DOCKER_HOST="$(PODMAN_HOST)" docker compose stop postgres

demo-setup:
	$(NPM) run demo:setup

api:
	$(NPM) run dev:api

mobile:
	$(NPM) run dev:mobile

web:
	$(NPM) run dev:web

android:
	cd apps/mobile && EXPO_PUBLIC_API_URL="$(ANDROID_API_URL)" $(NPM) exec -- expo run:android

android-apk:
	cd apps/mobile && $(NPM) exec -- expo prebuild --platform android --no-install
	cd apps/mobile/android && ./gradlew assembleDebug
	@printf '%s\n' 'Development APK: apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk'
	@printf '%s\n' 'This APK requires a running Expo development server.'

mobile-api:
	cd apps/mobile && node scripts/configure-api.mjs "$(API_URL)"

android-apk-release: mobile-api
	cd apps/mobile && $(NPM) exec -- expo prebuild --platform android --no-install
	cd apps/mobile/android && ./gradlew assembleRelease
	@printf '%s\n' 'Standalone test APK: apps/mobile/android/app/build/outputs/apk/release/app-release.apk'
	@printf '%s\n' 'Uses the generated debug signing key for testing only; not for store distribution.'

typecheck:
	$(NPM) run typecheck

test:
	$(NPM) test

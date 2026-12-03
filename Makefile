.DEFAULT_GOAL := help

NPM ?= npm
ANDROID_API_URL ?= http://10.0.2.2:4000

.PHONY: help setup api mobile web demo-setup android android-apk typecheck test

help:
	@printf '%s\n' \
		'make setup        Install dependencies and create missing .env files' \
		'make demo-setup   Create or rotate demo credentials (stop the API first)' \
		'make api          Start the API' \
		'make mobile       Start Expo for a phone or emulator' \
		'make web          Start the browser preview' \
		'make android      Build and run the development app on an Android device' \
		'make android-apk  Build a development APK (requires the Expo server)' \
		'make typecheck    Check TypeScript' \
		'make test         Run the project tests'

setup:
	$(NPM) ci
	@test -f apps/api/.env || cp apps/api/.env.example apps/api/.env
	@test -f apps/mobile/.env || cp apps/mobile/.env.example apps/mobile/.env
	@printf '%s\n' 'Environment files preserved or created. Review them before starting the app.'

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

typecheck:
	$(NPM) run typecheck

test:
	$(NPM) test

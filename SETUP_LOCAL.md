# Run Orbit locally

Run these commands from the repository root. You'll need Node.js 22.18+, npm, Make, Podman, the Docker CLI with Compose, and `lsof`.

## Quick setup

```bash
./setup.sh
```

The script installs dependencies, fills in missing local database settings, starts PostgreSQL, and initializes the schema. It adds a development-only Expo API URL if one isn't already set, and leaves any existing URL in `apps/mobile/.env` unchanged. If demo seeding is enabled with no password set, the script generates one in `apps/api/.env`. Demo data is seeded when the API starts, and only on an empty database.

After the script finishes, start `make api` and `make web` in separate terminals (see step 4). Review any warning about an existing Expo override before starting the UI.

Normal setup stops any existing Expo dev servers from this checkout and its API on the configured port (4000 by default). If Expo asks to switch from port 8081 or the API reports `EADDRINUSE`, run `./setup.sh --free-ports` before restarting both apps. This skips dependency installation and database setup. Use `./setup.sh --free-api-port` to stop only the API. Unrelated processes are left running.

For manual setup, run `make setup` first to install dependencies and create missing `.env` files, then follow the steps below.

## 1. Start PostgreSQL

```bash
podman machine start  # Skip if the machine is already running
make postgres-up
```

On macOS, enable Podman's Docker socket compatibility if `make postgres-up` cannot connect to the socket.

## 2. Configure the local API

In [`apps/api/.env`](./apps/api/.env), copy the `DATABASE_URL` and `POSTGRES_TEST_URL` lines from [`apps/api/.env.example`](./apps/api/.env.example). The example URLs point to the local `orbit` and `orbit_test` databases. Remove `DATABASE_PATH` if it is still present; the API no longer uses SQLite.

For demo data, set `SEED_DEMO=true` and choose a `DEMO_PASSWORD` of at least 12 characters before initializing the database. Seeding only runs on an empty database.

```bash
make database
```

## 3. Point the UI at the local API

Create or edit the gitignored `apps/mobile/.env.development.local` file and set:

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:4000
```

Leave the production URL in `apps/mobile/.env` unchanged. Restart Expo if it was already running.

## 4. Start the API and UI

In terminal 1:

```bash
make api
```

In terminal 2:

```bash
make web
```

- Check the API at [http://localhost:4000/health](http://localhost:4000/health).
- Open the UI at [http://localhost:8081](http://localhost:8081), or use the URL Expo prints. If it picks a port other than 8081, 8082, or 8083, add that exact origin to `WEB_ORIGINS` in `apps/api/.env` and restart the API.
- If you seeded a fresh database, sign in as `maya@orbit.demo` or `alex@orbit.demo` with your `DEMO_PASSWORD`.

To test on an Android emulator, use `http://10.0.2.2:4000` for `EXPO_PUBLIC_API_URL`, run `make mobile` instead of `make web`, and press `a`. For a physical phone on the same Wi-Fi, use your computer's LAN IP in place of `localhost` and scan Expo's QR code.

## Stop local development

From the repository root, run:

```bash
./setup.sh --cleanup
```

This stops this checkout's Expo dev servers (including web on alternate ports), its API, and the local PostgreSQL container. It keeps database data, configuration, and build outputs. To use the production backend in dev again, remove the local override from `apps/mobile/.env.development.local` and restart Expo.

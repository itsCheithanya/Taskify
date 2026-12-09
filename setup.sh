#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

mode="${1:-}"
if [[ "$#" -gt 1 || ( -n "$mode" && "$mode" != --free-api-port && "$mode" != --free-ports && "$mode" != --cleanup ) ]]; then
  printf 'Usage: %s [--free-api-port | --free-ports | --cleanup]\n' "$0" >&2
  exit 2
fi

tools=(node lsof)
if [[ -z "$mode" || "$mode" == --cleanup ]]; then
  tools+=(make docker)
fi
if [[ -z "$mode" ]]; then
  tools+=(npm)
fi
for tool in "${tools[@]}"; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'Required command not found: %s\n' "$tool" >&2
    exit 1
  fi
done
node -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 18)) { console.error("Node.js 22.18 or later is required."); process.exit(1); }'

if [[ -z "$mode" ]]; then
  docker compose version >/dev/null
  if [[ "$(uname -s)" == Darwin && -z "${PODMAN_HOST:-}" ]]; then
    state=$(podman machine inspect --format '{{.State}}') || {
      printf 'Initialize Podman with podman machine init, then rerun setup.\n' >&2
      exit 1
    }
    if [[ "$state" != running ]]; then
      podman machine start
    fi
  fi
  make setup
fi

node --input-type=module - "$mode" <<'NODE'
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { parseEnv } from "node:util";

const mode = process.argv[2];

function inspect(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error || (result.status !== 0 && (result.status !== 1 || result.stderr.trim()))) {
    throw new Error(`Could not inspect local processes with ${command}: ${result.error?.message ?? (result.stderr.trim() || result.signal || result.status)}`);
  }
  return result.stdout.trim();
}

function listeners(port) {
  const pids = inspect("lsof", ["-w", "-nP", "-t", port === undefined ? "-iTCP" : `-iTCP:${port}`, "-sTCP:LISTEN"]);
  return new Set(pids.split(/\s+/).filter((pid) => /^[1-9]\d*$/.test(pid)).map(Number));
}

function ownProcess(pid) {
  const info = inspect("ps", ["-ww", "-p", String(pid), "-o", "uid=", "-o", "ppid=", "-o", "command="]);
  const match = /^(\d+)\s+(\d+)\s+(.+)$/.exec(info);
  if (!match || Number(match[1]) !== process.getuid()) return null;
  const cwd = inspect("lsof", ["-w", "-a", "-p", String(pid), "-d", "cwd", "-Fn"])
    .split("\n").find((line) => line.startsWith("n"))?.slice(1);
  const args = /^(?:\/.*?\/)?node (?:--enable-source-maps )?(.+)$/.exec(match[3])?.[1];
  return { parent: Number(match[2]), args, cwd };
}

function canonicalPath(path) {
  if (!path || !isAbsolute(path) || !existsSync(dirname(path))) return path;
  return join(realpathSync(dirname(path)), basename(path));
}

async function stopListeners(targets, label, remaining) {
  for (const pid of targets) {
    console.log(`Stopping the previous ${label} (PID ${pid})...`);
    try {
      process.kill(pid, "SIGTERM");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
  const deadline = Date.now() + 5000;
  while (remaining()) {
    if (Date.now() >= deadline) throw new Error(`${label} did not release its listener within 5 seconds. Check the running process before restarting.`);
    await setTimeout(200);
  }
}

async function freeApiPort(port) {
  const root = process.cwd();
  const apiDir = `${root}/apps/api`;
  const targets = new Set();
  const apiPids = new Set();
  for (const pid of listeners(port)) {
    const server = ownProcess(pid);
    const entry = canonicalPath(server?.args);
    const relativeEntry = server?.cwd === apiDir && /^(\.\/)?dist\/index(\.js)?$/.test(entry ?? "");
    const absoluteEntry = [apiDir, root].includes(server?.cwd) &&
      [`${apiDir}/dist/index`, `${apiDir}/dist/index.js`].includes(entry);
    if (!server || (!relativeEntry && !absoluteEntry)) {
      if (!listeners(port).has(pid)) continue;
      const message = `Port ${port} is in use by PID ${pid}, which is not this checkout's Orbit API.`;
      if (mode !== "--cleanup") throw new Error(`${message} Stop it manually or choose a different PORT.`);
      console.warn(`${message} Leaving it running.`);
      continue;
    }
    const watcher = ownProcess(server.parent);
    const watchEntry = /^(.*) start --watch$/.exec(watcher?.args ?? "")?.[1];
    const isWatcher = watcher?.cwd === apiDir &&
      canonicalPath(watchEntry) === `${root}/node_modules/.bin/nest`;
    targets.add(isWatcher ? server.parent : pid);
    apiPids.add(pid);
  }

  if (apiPids.size) {
    await stopListeners(targets, `Orbit API on port ${port}`, () => [...listeners(port)].some((pid) => apiPids.has(pid)));
  }
  if (mode !== "--cleanup" && listeners(port).size) throw new Error(`API port ${port} is still occupied.`);
  if ((targets.size || mode) && !listeners(port).size) console.log(`API port ${port} is free.`);
}

async function stopExpo() {
  const root = process.cwd();
  const mobileDir = `${root}/apps/mobile`;
  const expoEntries = [root, mobileDir].flatMap((dir) =>
    ["node_modules/.bin/expo", "node_modules/expo/bin/cli"].map((path) => `${dir}/${path}`));
  const targets = new Set();
  for (const pid of listeners()) {
    const server = ownProcess(pid);
    if (server?.cwd !== mobileDir) continue;
    // Expo may omit --web in its process title, even when serving the web app.
    const entry = /^(.*?) start(?:\s|$)/.exec(server.args ?? "")?.[1];
    if (expoEntries.includes(canonicalPath(entry))) targets.add(pid);
  }
  if (targets.size) {
    await stopListeners(targets, "Orbit Expo dev server", () => [...listeners()].some((pid) => targets.has(pid)));
  }
}

function addSettings(path, values) {
  const lines = Object.entries(values).map(([key, value]) => `${key}=${value}`);
  if (lines.length) appendFileSync(path, `\n${lines.join("\n")}\n`, { mode: 0o600 });
}

const apiPath = "apps/api/.env";
const api = existsSync(apiPath) ? parseEnv(readFileSync(apiPath, "utf8")) : {};
const port = Number(process.env.PORT ?? api.PORT ?? "4000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("Set PORT to a valid local API port in apps/api/.env.");
}
if (mode) {
  if (mode !== "--free-api-port") await stopExpo();
  await freeApiPort(port);
  process.exit(0);
}

const example = parseEnv(readFileSync(`${apiPath}.example`, "utf8"));
const apiDefaults = {};
for (const key of ["DATABASE_URL", "POSTGRES_TEST_URL"]) {
  if (!api[key]) apiDefaults[key] = example[key];
  const configured = apiDefaults[key] ?? api[key];
  const url = URL.canParse(configured) ? new URL(configured) : null;
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.search ||
      (process.env[key] !== undefined && process.env[key] !== configured)) {
    console.error(`Setup requires a local ${key} in ${apiPath}. Check the file and unset any conflicting shell override.`);
    process.exit(1);
  }
}

const apiUrl = `http://localhost:${port}`;
const mobilePath = "apps/mobile/.env.development.local";
const mobile = existsSync(mobilePath) ? parseEnv(readFileSync(mobilePath, "utf8")) : {};

if ((process.env.SEED_DEMO ?? api.SEED_DEMO) === "true") {
  const password = process.env.DEMO_PASSWORD ?? api.DEMO_PASSWORD;
  if (!password && process.env.DEMO_PASSWORD === undefined) {
    apiDefaults.DEMO_PASSWORD = randomBytes(24).toString("hex");
  } else if ((password ?? "").length < 12) {
    console.error("Set DEMO_PASSWORD to at least 12 characters when SEED_DEMO=true.");
    process.exit(1);
  }
}

await stopExpo();
await freeApiPort(port);
addSettings(apiPath, apiDefaults);
if (!mobile.EXPO_PUBLIC_API_URL) {
  addSettings(mobilePath, { EXPO_PUBLIC_API_URL: apiUrl });
} else if (mobile.EXPO_PUBLIC_API_URL !== apiUrl) {
  console.log(`Kept the existing ${mobilePath} override. For browser testing, set EXPO_PUBLIC_API_URL=${apiUrl}.`);
}
if (process.env.EXPO_PUBLIC_API_URL && process.env.EXPO_PUBLIC_API_URL !== apiUrl) {
  console.log("Unset the conflicting EXPO_PUBLIC_API_URL in your shell before starting Expo.");
}
console.log(`Local API health check: ${apiUrl}/health`);
NODE

case "$mode" in
  --free-api-port|--free-ports) exit 0 ;;
  --cleanup)
    make postgres-stop
    printf 'Local Orbit services stopped. Database data and configuration were kept.\n'
    exit 0
    ;;
esac

make postgres-up
make database

printf '\nSetup complete. Run make api and make web in separate terminals.\n'
printf 'If SEED_DEMO=true and the database is empty, use DEMO_PASSWORD from apps/api/.env (or your shell override) to sign in.\n'

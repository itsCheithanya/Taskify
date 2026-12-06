import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { configureApi } from "./configure-api.mjs";

test("mobile API configuration verifies health and preserves other environment values", async () => {
  const dir = await mkdtemp(join(tmpdir(), "orbit-api-config-"));
  const env = join(dir, ".env");
  try {
    await writeFile(env, "OTHER_SETTING=keep\nEXPO_PUBLIC_API_URL=http://localhost:4000\n");
    const fetchApi = async (url) => {
      assert.equal(url, "https://backend.example.com/health");
      return Response.json({ status: "ok" });
    };
    await configureApi("https://backend.example.com/", env, fetchApi);
    assert.equal(await readFile(env, "utf8"),
      "OTHER_SETTING=keep\nEXPO_PUBLIC_API_URL=https://backend.example.com\n");
    const saved = await readFile(env, "utf8");
    for (const url of ["http://backend.example.com", "https://backend.example.com/api",
      "https://user:password@backend.example.com", "https://backend.example.com/?query=1"]) {
      await assert.rejects(configureApi(url, env, fetchApi));
    }
    await assert.rejects(configureApi("https://backend.example.com", env,
      async () => Response.json({ status: "unavailable" })), /health check failed/);
    assert.equal(await readFile(env, "utf8"), saved);
  } finally {
    await rm(dir, { recursive: true });
  }
});

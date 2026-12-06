import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

export async function configureApi(input, envPath, fetchApi = fetch) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("API_URL must be an HTTPS origin without credentials, a path, query or fragment.");
  }
  const response = await fetchApi(`${url.origin}/health`, {
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  if (!response.ok || (await response.json()).status !== "ok") {
    throw new Error("The backend health check failed; the mobile endpoint was not changed.");
  }
  let env = "";
  try {
    env = await readFile(envPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const line = `EXPO_PUBLIC_API_URL=${url.origin}`;
  env = /^EXPO_PUBLIC_API_URL=.*$/m.test(env)
    ? env.replace(/^EXPO_PUBLIC_API_URL=.*$/gm, line)
    : `${env}${env && !env.endsWith("\n") ? "\n" : ""}${line}\n`;
  await writeFile(envPath, env, "utf8");
  return url.origin;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const origin = await configureApi(process.argv[2], new URL("../.env", import.meta.url));
    console.log(`Verified backend and saved mobile API URL: ${origin}`);
  } catch (error) {
    console.error(`Could not configure mobile API: ${error.message}`);
    process.exitCode = 1;
  }
}

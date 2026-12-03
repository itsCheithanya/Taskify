import { openDatabase, seedDatabase } from "./database.ts";
import { createApp } from "./app.ts";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");
const db = openDatabase(process.env.DATABASE_PATH ?? "orbit.db");
if (process.env.SEED_DEMO === "true") seedDatabase(db, process.env.DEMO_PASSWORD ?? "");
const port = Number(process.env.PORT ?? 4000);
const app = await createApp(db, { worker: true });
await app.listen(port, process.env.HOST ?? "0.0.0.0");
console.log(`Orbit NestJS API listening on port ${port}`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app
      .close()
      .then(() => {
        db.close();
        process.exit(0);
      })
      .catch((error) => {
        console.error("Orbit could not shut down cleanly:", error);
        process.exit(1);
      });
  });
}

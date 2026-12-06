import { createApp } from "./app.ts";
import { openRuntimeDatabase } from "./runtime-database.ts";
import { deliverPush, refreshInbox } from "./notifications.ts";
import { OrbitService } from "./orbit.service.ts";
import { createServerlessHandler } from "./vercel-handler.ts";

export default createServerlessHandler(async () => {
  const db = await openRuntimeDatabase(process.env.DATABASE_URL, { seed: false });
  try {
    const app = await createApp(db, { worker: false });
    const service = app.get(OrbitService);
    return {
      handle: app.getHttpAdapter().getInstance(),
      runNotifications: () => db.runExclusive("notifications", async () => {
        await refreshInbox(db, service.timezone);
        await deliverPush(db, service.timezone);
      }),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
});

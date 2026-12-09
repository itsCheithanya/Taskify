import { createApp } from "./routes/app.ts";
import { openRuntimeDatabase } from "./models/runtime-database.ts";
import { deliverPush, refreshInbox } from "./services/notifications.ts";
import { WorkspaceContext } from "./services/workspace-context.ts";
import { createServerlessHandler } from "./routes/vercel-handler.ts";

export default createServerlessHandler(async () => {
  const db = await openRuntimeDatabase(process.env.DATABASE_URL, { seed: false });
  try {
    const app = await createApp(db, { worker: false });
    const context = app.get(WorkspaceContext);
    return {
      handle: app.getHttpAdapter().getInstance(),
      runNotifications: () => db.runExclusive("notifications", async () => {
        await refreshInbox(db, context.timezone);
        await deliverPush(db, context.timezone);
      }),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
});

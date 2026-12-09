import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { DATABASE, WORKER_ENABLED, WorkspaceContext } from "./workspace-context.ts";
import { deliverPush, refreshInbox } from "./notifications.ts";

@Injectable()
export class NotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private pending: Promise<void> | null = null;
  private readonly logger = new Logger(NotificationWorker.name);
  constructor(
    @Inject(DATABASE) private readonly db: RuntimeStore,
    @Inject(WORKER_ENABLED) private readonly enabled: boolean,
    private readonly context: WorkspaceContext,
  ) {}
  onModuleInit() {
    if (!this.enabled) return;
    this.timer = setInterval(() => this.tick(), 60_000);
    this.tick();
  }
  private tick() {
    if (this.pending) return;
    this.pending = this.deliver().finally(() => {
      this.pending = null;
    });
  }
  private async deliver() {
    try {
      await this.db.runExclusive("notifications", async () => {
        await refreshInbox(this.db, this.context.timezone);
        await deliverPush(this.db, this.context.timezone);
      });
    } catch (error) {
      this.logger.error(
        "Orbit notification worker failed",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.pending;
  }
}

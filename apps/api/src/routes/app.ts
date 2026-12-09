import "reflect-metadata";
import { Module } from "@nestjs/common";
import type { DynamicModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import type { RuntimeStore } from "../models/runtime-database.ts";
import { HealthController } from "../controllers/health.controller.ts";
import { AuthController } from "../controllers/auth.controller.ts";
import { DelegatesController } from "../controllers/delegates.controller.ts";
import { WorkspaceController } from "../controllers/workspace.controller.ts";
import { ReportingController } from "../controllers/reporting.controller.ts";
import { TasksController } from "../controllers/tasks.controller.ts";
import { ProjectsController } from "../controllers/projects.controller.ts";
import { TeamsController } from "../controllers/teams.controller.ts";
import { InboxController } from "../controllers/inbox.controller.ts";
import { SessionGuard } from "../middlewares/session.guard.ts";
import { ApiExceptionFilter } from "../middlewares/api-exception.filter.ts";
import { CLOCK, DATABASE, WorkspaceContext, WORKER_ENABLED } from "../services/workspace-context.ts";
import { AuthService } from "../services/auth.service.ts";
import { WorkspaceService } from "../services/workspace.service.ts";
import { TasksService } from "../services/tasks.service.ts";
import { ProjectsService } from "../services/projects.service.ts";
import { TeamsService } from "../services/teams.service.ts";
import { InboxService } from "../services/inbox.service.ts";
import { ReportingService } from "../services/reporting.service.ts";
import { DelegatesService } from "../services/delegates.service.ts";
import { NotificationWorker } from "../services/notification.worker.ts";

@Module({})
export class OrbitModule {
  static register(db: RuntimeStore, options: { now?: () => Date; worker?: boolean }): DynamicModule {
    return {
      module: OrbitModule,
      controllers: [
        HealthController,
        AuthController,
        DelegatesController,
        WorkspaceController,
        TasksController,
        ProjectsController,
        TeamsController,
        ReportingController,
        InboxController,
      ],
      providers: [
        { provide: DATABASE, useValue: db },
        { provide: CLOCK, useValue: options.now ?? (() => new Date()) },
        { provide: WORKER_ENABLED, useValue: options.worker ?? false },
        WorkspaceContext,
        AuthService,
        WorkspaceService,
        TasksService,
        ProjectsService,
        TeamsService,
        InboxService,
        ReportingService,
        DelegatesService,
        SessionGuard,
        NotificationWorker,
      ],
    };
  }
}
export async function createApp(
  db: RuntimeStore,
  options: { now?: () => Date; worker?: boolean } = {},
) {
  const store = db;
  const app = await NestFactory.create(OrbitModule.register(store, options), { bodyParser: false });
  app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
    void store.runInContext(() => new Promise<void>((resolve) => {
      res.once("finish", resolve);
      res.once("close", resolve);
      next();
    })).catch(next);
  });
  app.use(helmet());
  app.enableCors({
    origin: (process.env.WEB_ORIGINS ?? "http://localhost:8081,http://localhost:8082,http://localhost:8083").split(","),
  });
  app.use(express.json({ limit: "32kb" }));
  app.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Please wait a minute." },
    }),
  );
  app.use(
    "/api/login",
    rateLimit({
      windowMs: 900_000,
      limit: 25,
      message: { error: "Too many sign-in attempts. Try again in 15 minutes." },
    }),
  );
  app.use(
    "/api/signup",
    rateLimit({
      windowMs: 900_000,
      limit: 25,
      message: { error: "Too many account creation attempts. Try again in 15 minutes." },
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  await app.init();
  return app;
}

import "reflect-metadata";
import { Catch, HttpException, Logger, Module } from "@nestjs/common";
import type { ArgumentsHost, DynamicModule, ExceptionFilter } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import express from "express";
import type { Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { RuntimeStore } from "./runtime-database.ts";
import {
  AuthController,
  DelegatesController,
  HealthController,
  InboxController,
  ProjectsController,
  ReportingController,
  SessionGuard,
  TasksController,
  TeamsController,
  WorkspaceController,
} from "./controllers.ts";
import { CLOCK, DATABASE, OrbitService, WORKER_ENABLED } from "./orbit.service.ts";
import { NotificationWorker } from "./notification.worker.ts";

@Catch()
class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof z.ZodError) {
      response.status(400).json({ error: error.issues.map((issue) => issue.message).join(" ") });
    } else if (error instanceof HttpException) {
      response
        .status(error.getStatus())
        .json({ error: error.getStatus() === 404 ? "This item is unavailable." : error.message });
    } else if (error instanceof SyntaxError && "body" in error) {
      response.status(400).json({ error: "Invalid JSON request." });
    } else if (
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "entity.too.large"
    ) {
      response.status(413).json({ error: "Request is too large." });
    } else {
      this.logger.error(
        "Orbit API request failed",
        error instanceof Error ? error.stack : String(error),
      );
      response
        .status(500)
        .json({ error: "The server could not complete this request. Please retry." });
    }
  }
}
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
        OrbitService,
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

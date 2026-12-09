import { Catch, HttpException, Logger } from "@nestjs/common";
import type { ArgumentsHost, ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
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

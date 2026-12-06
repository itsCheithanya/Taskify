import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ServerlessApplication {
  handle(request: IncomingMessage, response: ServerResponse): void;
  runNotifications(): Promise<boolean>;
}

type Initialize = () => Promise<ServerlessApplication>;

export function createServerlessHandler(initialize: Initialize, environment = process.env) {
  let application: Promise<ServerlessApplication> | undefined;

  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const path = request.url?.split('?')[0];
    const cron = path === '/api/cron/notifications';
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    const json = (status: number, body: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(body));
    };

    if (cron) {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        json(405, { error: 'Use GET for scheduled notifications.' });
        return;
      }
      const secret = environment.CRON_SECRET;
      const authorization = request.headers.authorization;
      if (!secret || secret.length < 16 || !authorization) {
        json(401, { error: 'Unauthorized.' });
        return;
      }
      const expected = Buffer.from(`Bearer ${secret}`);
      const received = Buffer.from(authorization);
      if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
        json(401, { error: 'Unauthorized.' });
        return;
      }
      if (environment.VERCEL_ENV !== 'production') {
        json(403, { error: 'Scheduled notifications are enabled only in production.' });
        return;
      }
    }

    try {
      application ??= initialize().catch(error => {
        application = undefined;
        throw error;
      });
      const ready = await application;
      if (cron) {
        const ran = await ready.runNotifications();
        json(200, { status: ran ? 'completed' : 'already-running' });
        return;
      }
      await new Promise<void>((resolve, reject) => {
        response.once('finish', resolve);
        response.once('close', resolve);
        response.once('error', reject);
        ready.handle(request, response);
      });
    } catch (error) {
      console.error('Orbit serverless request failed:', error);
      if (!response.headersSent) json(503, { error: 'Orbit is temporarily unavailable.' });
      else if (!response.writableEnded) response.destroy();
    }
  };
}

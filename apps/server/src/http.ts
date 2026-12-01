import type { NestExpressApplication } from '@nestjs/platform-express';
import { static as serveStatic, type Request, type Response, type NextFunction } from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readPort } from './config';
import { configureApiDocs } from './api-docs';

function localOrigin(host: string | undefined) {
  return /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/i.test(host ?? '') ? `http://${host}` : undefined;
}

function isReading(request: Request) {
  return request.method === 'GET' || request.method === 'HEAD';
}

function isAllowed(request: Request, webPort: number) {
  const ownOrigin = localOrigin(request.headers.host);
  if (!ownOrigin) return false;
  if (isReading(request)) return true;

  const origin = request.get('Origin');
  const allowed = [ownOrigin, `http://127.0.0.1:${webPort}`, `http://localhost:${webPort}`];
  if (origin && !allowed.includes(origin)) return false;
  const site = request.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return false;

  const noBody = !Number(request.get('Content-Length')) && !request.get('Transfer-Encoding');
  const contentType = request.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  return contentType === 'application/json' || (request.method === 'DELETE' && noBody);
}

export function configureHttp(app: NestExpressApplication, webDirectory: string) {
  const webPort = readPort('WEB_PORT', 4311);
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    response.setHeader('X-Frame-Options', 'DENY');
    if (isAllowed(request, webPort)) return next();
    response.status(403).json({
      error: { code: 'forbidden_origin', message: '로컬 대시보드 주소와 JSON 요청 형식을 확인하세요.' },
    });
  });

  configureApiDocs(app);
  const staticFiles = serveStatic(webDirectory, {
    index: false, redirect: false,
    setHeaders(response, filename) {
      if (filename === index) {
        response.setHeader('Cache-Control', 'no-cache');
      } else if (/-[a-zA-Z0-9_-]{8,}\.[a-z0-9]+$/i.test(filename)) {
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  });
  const index = join(webDirectory, 'index.html');
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (!isReading(request) || /^\/api(?:\/|$)/i.test(request.path)) return next();
    staticFiles(request, response, (error?: unknown) => {
      if (error) return next(error);
      if (request.path !== '/' && !/\btext\/html\b/i.test(request.get('Accept') ?? '')) return next();
      response.setHeader('Cache-Control', 'no-cache');
      if (existsSync(index)) {
        response.sendFile(index, { cacheControl: false });
      } else {
        response.status(503).type('text/plain').send('대시보드를 빌드하려면 npm run build를 실행하세요.');
      }
    });
  });
}

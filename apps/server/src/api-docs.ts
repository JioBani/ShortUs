import { dirname, join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { projectDirectory } from './config';

const docsPath = '/api/docs';
const specPath = '/api/openapi.yaml';
const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>쇼츠 대본 품질 판정 API 문서</title>
  <link rel="stylesheet" href="${docsPath}/swagger-ui.css">
  <script defer src="${docsPath}/swagger-ui-bundle.js"></script>
  <script defer src="${docsPath}/init.js"></script>
</head>
<body><div id="swagger-ui"></div></body>
</html>`;
const setup = `SwaggerUIBundle({
  url: '${specPath}',
  dom_id: '#swagger-ui',
  validatorUrl: null,
  supportedSubmitMethods: [],
  queryConfigEnabled: false
});`;

export function configureApiDocs(app: NestExpressApplication) {
  const swaggerDirectory = dirname(require.resolve('swagger-ui-dist/swagger-ui-bundle.js'));
  const spec = join(projectDirectory, 'design/openapi.yaml');
  app.use(specPath, (request: Request, response: Response, next: NextFunction) => {
    if (!['GET', 'HEAD'].includes(request.method) || request.path !== '/') return next();
    response.type('application/yaml').sendFile(spec);
  });
  app.use(docsPath, (request: Request, response: Response, next: NextFunction) => {
    if (!['GET', 'HEAD'].includes(request.method)) return next();
    if (request.path === '/') {
      response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
      return response.type('html').send(html);
    }
    if (request.path === '/init.js') return response.type('js').send(setup);
    if (request.path === '/swagger-ui.css' || request.path === '/swagger-ui-bundle.js') {
      return response.sendFile(join(swaggerDirectory, request.path.slice(1)));
    }
    return next();
  });
}

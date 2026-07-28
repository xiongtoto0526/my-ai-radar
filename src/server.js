require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { getRuntimeConfig, validateApiServerEnv } = require('./config');
const {
  handleHealth,
  handleHistory,
  handlePublicHistory,
  handleRun,
  sendJson
} = require('./httpHandlers');

const PUBLIC_ROOT = path.resolve(__dirname, '..', 'public');
const STATIC_CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function sendNotFound(response) {
  sendJson(response, 404, {
    error: 'Not Found'
  });
}

async function servePublicFile(request, response, url) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return false;
  }

  let rawPathname;
  try {
    rawPathname = decodeURIComponent((request.url || '/').split('?')[0]);
  } catch {
    sendNotFound(response);
    return true;
  }

  const pathSegments = rawPathname.replaceAll('\\', '/').split('/');
  if (pathSegments.includes('..')) {
    sendNotFound(response);
    return true;
  }

  const requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const normalizedPath = path.normalize(requestedPath).replace(/^[/\\]+/u, '');
  const filePath = path.resolve(PUBLIC_ROOT, normalizedPath);
  const extension = path.extname(filePath).toLowerCase();
  const withinPublicRoot = filePath.startsWith(`${PUBLIC_ROOT}${path.sep}`);

  if (!withinPublicRoot || !STATIC_CONTENT_TYPES[extension]) {
    sendNotFound(response);
    return true;
  }

  let stats;
  try {
    stats = await fs.promises.stat(filePath);
  } catch {
    sendNotFound(response);
    return true;
  }

  if (!stats.isFile()) {
    sendNotFound(response);
    return true;
  }

  response.writeHead(200, {
    'Content-Type': STATIC_CONTENT_TYPES[extension],
    'Content-Length': stats.size,
    'X-Content-Type-Options': 'nosniff'
  });

  if (request.method === 'HEAD') {
    response.end();
    return true;
  }

  fs.createReadStream(filePath).pipe(response);
  return true;
}

function createServer() {
  const runtimeConfig = getRuntimeConfig();
  validateApiServerEnv(runtimeConfig);

  return http.createServer(async (request, response) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);

    if (request.method === 'GET' && url.pathname === '/health') {
      handleHealth(response);
      return;
    }

    if (request.method === 'GET' && url.pathname === '/history') {
      await handleHistory(request, response);
      return;
    }

    if (url.pathname === '/api/public/history') {
      await handlePublicHistory(request, response);
      return;
    }

    if (request.method === 'POST' && url.pathname === '/run') {
      await handleRun(request, response);
      return;
    }

    const served = await servePublicFile(request, response, url);
    if (!served) {
      sendNotFound(response);
    }
  });
}

function startServer() {
  const runtimeConfig = getRuntimeConfig();
  validateApiServerEnv(runtimeConfig);

  const server = createServer();
  server.listen(runtimeConfig.apiPort, () => {
    console.log(`[api] listening on port ${runtimeConfig.apiPort}`);
  });

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  createServer,
  servePublicFile,
  startServer
};

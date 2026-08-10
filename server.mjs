// lantern: the whole runtime, in one file.
//
// Node built-ins only. No package.json, no dependencies, no build, no install.
// Start it with:  node server.mjs
//
// Configuration comes from the environment so a supervisor (Roubo) can template
// a per-bench port in without the file changing:
//
//   PORT        the port to listen on            (default 4700)
//   BENCH       the bench number this instance serves, e.g. 3
//   ROUBO_BENCH alias for BENCH
//
// When no bench number is given, one is derived from the working directory
// (a `bench-<N>` path segment, slugged or not, which is how Roubo lays worktrees
// out) and, as a last resort, from the port. Two instances on two ports therefore
// always render as two visibly different pages, even when started by hand.
//
// Every request is logged to stdout as one line, so a supervisor capturing the
// process output can see what an instance is actually serving. Listen failures
// still go to stderr.

import http from 'node:http';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4700;
// Headers set through writeHead are not readable back off the response, so the
// size that went out is stashed here for the log line instead of re-derived.
const BYTES = Symbol('bytes');

// Fixed palette. A bench always lands on the same colour and the same word, so
// "the amber one" means the same bench all session.
const PALETTE = [
  { name: 'AMBER', bg: '#f08c00', ink: '#1c0f00' },
  { name: 'COBALT', bg: '#1546d4', ink: '#eaf0ff' },
  { name: 'CRIMSON', bg: '#c2002f', ink: '#fff0f2' },
  { name: 'JADE', bg: '#00794f', ink: '#e8fff5' },
  { name: 'VIOLET', bg: '#6323c7', ink: '#f4ecff' },
  { name: 'TEAL', bg: '#00727f', ink: '#e6fdff' },
  { name: 'MAGENTA', bg: '#ab006c', ink: '#ffeaf6' },
  { name: 'SLATE', bg: '#2b3742', ink: '#eef4fa' },
];

function readPort(env) {
  const raw = env.PORT ?? env.LANTERN_PORT ?? '';
  const parsed = Number.parseInt(String(raw).trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : DEFAULT_PORT;
}

function readBenchNumber(env, cwd) {
  for (const raw of [env.BENCH, env.ROUBO_BENCH, env.BENCH_NUMBER]) {
    const parsed = Number.parseInt(String(raw ?? '').trim(), 10);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  // Bench directories are usually slugged (`bench-3-issue-815-...`), so the
  // number is followed by a hyphen rather than by a separator or end-of-string.
  // A word boundary matches both shapes and still rejects `bench-12abc`.
  const fromPath = /(?:^|[/\\])bench-(\d+)\b/.exec(cwd);
  if (fromPath) return Number.parseInt(fromPath[1], 10);
  return null;
}

function resolveIdentity(env, cwd) {
  const port = readPort(env);
  const bench = readBenchNumber(env, cwd);
  // Whatever we know, it seeds the palette; the port keeps hand-started
  // instances distinct from each other.
  const seed = bench ?? port;
  return {
    port,
    bench,
    label: bench === null ? 'PORT' : 'BENCH',
    figure: bench === null ? String(port) : String(bench),
    ...PALETTE[(seed - 1) % PALETTE.length],
  };
}

function send(req, res, status, contentType, body, extraHeaders = {}) {
  const bytes = Buffer.byteLength(body);
  res[BYTES] = bytes;
  res.writeHead(status, {
    'content-type': contentType,
    'content-length': bytes,
    'cache-control': 'no-store',
    ...extraHeaders,
  });
  // HEAD describes the body without sending it, so the count above is still the
  // right one to log: it is what content-length promised.
  res.end(req.method === 'HEAD' ? undefined : body);
}

function formatLogLine(identity, req, res, elapsedMs) {
  // One request per line, fixed order, no multi-line entries, so the pane stays
  // greppable when several instances interleave into the same capture.
  const who = identity.bench === null ? `port ${identity.port}` : `bench ${identity.bench}`;
  return [
    new Date().toISOString(),
    `lantern[${who}]`,
    String(req.method ?? '-').padEnd(4),
    (req.url ?? '/').split('?')[0],
    String(res.statusCode),
    `${res[BYTES] ?? 0}B`,
    `${elapsedMs.toFixed(1)}ms`,
  ].join(' ');
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
}

function renderPage(identity) {
  const { name, bg, ink, label, figure, port, bench } = identity;
  // When there is no bench number the port is already the headline figure, so
  // repeating it underneath would just be noise.
  const footer = bench === null ? '' : `\n  <div class="port">PORT ${escapeHtml(port)}</div>`;
  // One self-contained document: no stylesheet, no font, no script, no image,
  // nothing fetched over the network. Sizes are viewport-relative so the key
  // text stays huge when the window is shared and scaled down.
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>lantern ${escapeHtml(label.toLowerCase())} ${escapeHtml(figure)} (${escapeHtml(name)})</title>
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    background: ${bg};
    color: ${ink};
    font-family: ui-sans-serif, system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5vh;
    padding: 3vmin;
    text-align: center;
    overflow: hidden;
  }
  .brand {
    font-size: clamp(0.9rem, 2.4vw, 2rem);
    font-weight: 700;
    letter-spacing: 0.6em;
    text-indent: 0.6em;
    opacity: 0.75;
  }
  .label {
    font-size: clamp(1.6rem, 7vw, 6rem);
    font-weight: 800;
    letter-spacing: 0.22em;
    text-indent: 0.22em;
    line-height: 1;
  }
  .figure {
    font-size: clamp(9rem, 42vh, 40rem);
    font-weight: 900;
    line-height: 0.82;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;
  }
  .name {
    font-size: clamp(2rem, 9vw, 8rem);
    font-weight: 800;
    letter-spacing: 0.16em;
    text-indent: 0.16em;
    line-height: 1;
  }
  .port {
    margin-top: 2vh;
    font-size: clamp(1rem, 2.6vw, 2.2rem);
    font-weight: 600;
    letter-spacing: 0.12em;
    opacity: 0.8;
    font-variant-numeric: tabular-nums;
  }
</style>
</head>
<body>
  <div class="brand">LANTERN</div>
  <div class="label">${escapeHtml(label)}</div>
  <div class="figure">${escapeHtml(figure)}</div>
  <div class="name">${escapeHtml(name)}</div>${footer}
</body>
</html>
`;
}

const identity = resolveIdentity(process.env, process.cwd());

const server = http.createServer((req, res) => {
  const startedAt = process.hrtime.bigint();
  // On finish rather than up front: the status and the byte count are only
  // settled once the response has gone out.
  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    console.log(formatLogLine(identity, req, res, elapsedMs));
  });

  const path = (req.url ?? '/').split('?')[0];

  if (path !== '/') {
    send(req, res, 404, 'text/plain; charset=utf-8', 'not found\n');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(req, res, 405, 'text/plain; charset=utf-8', 'method not allowed\n', {
      allow: 'GET, HEAD',
    });
    return;
  }

  send(req, res, 200, 'text/html; charset=utf-8', renderPage(identity));
});

server.on('error', (err) => {
  console.error(`lantern: cannot listen on ${HOST}:${identity.port}: ${err.message}`);
  process.exit(1);
});

server.listen(identity.port, HOST, () => {
  const who = identity.bench === null ? 'unnumbered bench' : `bench ${identity.bench}`;
  console.log(`lantern ${who} (${identity.name}) listening on http://${HOST}:${identity.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`lantern: ${signal} received, shutting down`);
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
  });
}

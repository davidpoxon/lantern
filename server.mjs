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
// The page also shows how long the instance has been up, measured from server
// start rather than from first request, so an idle bench still counts.

import http from 'node:http';

const HOST = '127.0.0.1';
const DEFAULT_PORT = 4700;
const STARTED_AT = Date.now();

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

function formatUptime(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const seconds = total % 60;
  const minutes = Math.floor(total / 60) % 60;
  const hours = Math.floor(total / 3600);
  if (hours) return hours + 'h ' + String(minutes).padStart(2, '0') + 'm';
  if (minutes) return minutes + 'm ' + String(seconds).padStart(2, '0') + 's';
  return seconds + 's';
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
  // One self-contained document: no stylesheet, no font, no image, and the one
  // script is inline, so nothing is fetched over the network. Sizes are
  // viewport-relative so the key text stays huge when the window is shared and
  // scaled down.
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
  /* Deliberately smaller than .port: the bench number and the palette name stay
     the headline, and this is a detail read second. */
  .uptime {
    margin-top: 0.6vh;
    font-size: clamp(0.85rem, 2vw, 1.6rem);
    font-weight: 600;
    letter-spacing: 0.12em;
    opacity: 0.65;
    font-variant-numeric: tabular-nums;
  }
</style>
</head>
<body>
  <div class="brand">LANTERN</div>
  <div class="label">${escapeHtml(label)}</div>
  <div class="figure">${escapeHtml(figure)}</div>
  <div class="name">${escapeHtml(name)}</div>${footer}
  <div class="uptime" id="uptime">up ${escapeHtml(formatUptime(Date.now() - STARTED_AT))}</div>
<script>
  // The server's own formatter, serialised into the page, so the ticking value
  // and the rendered one cannot drift apart.
  const formatUptime = ${formatUptime.toString()};
  const startedAt = ${STARTED_AT};
  const el = document.getElementById('uptime');
  setInterval(() => {
    el.textContent = 'up ' + formatUptime(Date.now() - startedAt);
  }, 1000);
</script>
</body>
</html>
`;
}

const identity = resolveIdentity(process.env, process.cwd());

const server = http.createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];

  if (path !== '/') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found\n');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    res.end('method not allowed\n');
    return;
  }

  const body = renderPage(identity);
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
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

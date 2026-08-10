# lantern

A small demo project: a tiny HTTP service used to show a development workflow end to end.

It is intentionally minimal. There are no third-party dependencies and no build step, so the
whole thing can be read in a couple of minutes and started with a single command.

## Requirements

- Node.js 24 or newer

## Running it

```bash
node server.mjs
```

That is the whole thing. There is no `package.json`, no install step and no build: `server.mjs`
imports `node:http` and nothing else. Open <http://127.0.0.1:4700/> and the page tells you which
instance answered.

The server binds to `127.0.0.1` only and answers `GET /`. Every other path renders a 404 page in the same palette. `SIGINT` and
`SIGTERM` shut it down cleanly, so a supervisor can stop it without leaving the port held.

## Configuration

Everything is read from the environment, so a supervisor can template values in per instance
without the file changing.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `4700` | The port to listen on. `LANTERN_PORT` is accepted as an alias. |
| `BENCH` | derived | The bench number this instance serves, e.g. `3`. `ROUBO_BENCH` and `BENCH_NUMBER` are accepted as aliases. |

### How an instance decides what it is

The page has to be tellable apart from another instance at a glance, on a shared screen, so each
instance resolves an identity at startup. First match wins:

1. `BENCH` / `ROUBO_BENCH` / `BENCH_NUMBER`, if set to a positive integer.
2. A `bench-<N>` segment in the working directory, with or without a trailing slug, which is how
   worktrees are laid out at `~/.roubo/workspaces/lantern/bench-<N>-<slug>/`. This is the usual
   path, and it means an instance identifies itself correctly with no configuration at all.
3. The port. Nothing is configured, but two instances on two ports still render differently.

That identity picks a fixed colour and a fixed word from a small built-in palette, so the same
bench is the same colour every time it starts. Run two instances to see it:

```bash
BENCH=1 PORT=4701 node server.mjs &
BENCH=2 PORT=4702 node server.mjs &
```

Setting `BENCH` explicitly keeps the example honest in any directory. Run from inside a bench
worktree both instances would derive the same bench number from the path, as they should, and the
two pages would differ only in the port line.

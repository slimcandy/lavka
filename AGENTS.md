# CONSTRAINTS

- Work only inside the current directory. Its path may contain spaces and non-Latin characters: quote it. Do not move or copy the project to /tmp or anywhere else.
- Do not search outside the project directory. No `find ~`, `find /`, `ls ~`.
- No `deno-lint-ignore`, `@ts-ignore`, `@ts-expect-error` comments anywhere; fix the code instead (async functions without await: drop `async`; buttons: `type="button"`).
- Do not run `find` or `grep -r` over /, ~, /Users, /root or ~/.cache: such a command never returns and ends the run. Search only inside the current directory (node_modules/ holds the dependency sources). Handlers and pages get their types from `define.handlers` and `define.page`; write `POST: async (ctx) => {...}` and `define.page((ctx) => ...)` without type annotations on ctx.
- Do not stop processes you did not start. No pkill, no killall, no kill by name. Start servers in the background, save the PID, stop them by that PID.
- Commands must not wait for input: no `cat` without a file argument, no `read`, no interactive prompts. Run servers and other long-running commands in the background or with a timeout.
- Port 8000 may be used by the model server you are running on. Do not bind to it and do not stop anything on it. The Fresh dev server uses port 5173.
- The built site uses no external resources: no images, fonts, CDNs or analytics from other origins. Use the system font.
- Do not modify static/products/.
- Do not modify or delete checks to make them pass: no weakened assertions, no skip/ignore, no disabled lint rules. If a check blocks you, report it.
- Work alone. Do not start subagents.
- Do not report the work as done until `deno task check` exits with code 0.

# PROJECT COMMANDS

- `deno task seed` — recreates data/lavka.db from scratch
- `deno task dev` — runs the site (OTEL_DENO=true)
- `deno task build` — builds for production
- `deno task start` — serves the built site
- `deno task check` — runs all checks (fmt, lint, check, build, test)

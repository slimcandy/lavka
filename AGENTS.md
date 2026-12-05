# CONSTRAINTS

- Work only inside the current directory. Its path may contain spaces and non-Latin characters: quote it. Do not move or copy the project elsewhere.
- Search only inside the current directory (node_modules/ holds the dependency sources). No `find` or `grep -r` over `/`, `~`, `/Users` or caches: such a command does not finish.
- Do not commit and do not push. The owner reviews the diff and commits.
- Do not modify `prompts/`, `static/products/`, the checks or their settings: `lefthook.yml`, `.pi/`, `.cc-safety-net/`, and the `check`, `check:fast`, `check:full`, `hooks` tasks once they exist.
- Do not make a failing check pass by weakening it: no changed or skipped assertions, no disabled lint rules, no `deno-lint-ignore`, `@ts-ignore`, `@ts-expect-error` comments. Fix the code. If a check cannot pass, report it.
- Code identifiers, log strings, file and folder names are in English. Comments may be in Russian and explain why, not what. All text the site shows to users is in Russian.
- Do not stop processes you did not start: no `pkill`, no `killall`. Start servers in the background, save the PID, stop them by that PID.
- Commands must not wait for input. Run servers and other long commands in the background or with a timeout.
- Port 8000 belongs to the model server you are running on. Do not bind to it and do not stop it. The dev server uses port 5173.
- The built site makes no requests to other origins: no external images, fonts, CDNs or analytics. Use the system font.
- Do not report the work as done until `deno task check` exits with code 0.
- Read DECISIONS.md before changing the stack, the model, the protocol or the protection layers.
- Never skip git hooks: no `--no-verify`.

# PROJECT COMMANDS

The project has no code yet. These tasks appear in `deno.json` with the first build of the site:

- `deno task seed` — recreates data/lavka.db from scratch
- `deno task dev` — runs the site in development mode
- `deno task build` — builds for production
- `deno task start` — serves the built site
- `deno task check:fast` — format and lint; runs before every commit and after every edit by pi
- `deno task check:full` — types, build, tests; runs before every push and before pi stops
- `deno task check` — both
- `deno task hooks` — installs the git hooks, run once after cloning

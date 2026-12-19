# env-guard

A Claude Code mod that keeps Claude away from your secrets. It stops Claude from reading, editing or committing `.env` files and other secret files (`credentials.json`, `token.json` and the like), while template files such as `.env.example` stay fully usable.

## What it blocks

- The Read, Edit and Write tools on `.env`, `.env.local`, `.env.production`, `prod.env` and similar files
- The same for these files, wherever they are: `credentials.json` and `token.json` (Google OAuth), `.credentials.json` (Claude Code's login) and `notebook_secret` (Jupyter)
- Bash commands that would print or stage one: `cat .env`, `grep KEY .env`, `source .env && …`, `git add .env`, `cat token.json`
- Any `git commit` (including `git commit -a`) while one of these files is staged, which also catches one swept in by `git add .`

When it blocks a call it shows a toast and tells Claude to use `.env.example`, or to ask you to make the change in `.env` yourself.

## What it allows

- `.env.example`, `.env.sample`, `.env.template`, `.env.dist`
- Commands that don't print the contents: `cp .env.example .env`, `ls`, `test -f .env`, `touch`, `chmod`
- Passing the file to a tool: `uv run --env-file .env …`, `docker compose --env-file=.env …`
- `git rm --cached .env`

It cannot see a program that reads the file itself (for example `load_dotenv()` in a script), since blocking that would break your apps. If the guard itself fails, it blocks the call rather than letting it through.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install env-guard --marketplace DJdeGoede/claude-env-guard
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```
claude plugin install env-guard --marketplace DJdeGoede/claude-env-guard
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `DJdeGoede/claude-env-guard`, then Add plugin.

To switch it off for a while: `/plugin`, disable env-guard, then `/reload-plugins`.

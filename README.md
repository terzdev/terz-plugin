# Terz plugin

Download counts for the npm packages you maintain, in your assistant.

Ask "how many times was my package downloaded this week?" and your assistant reads the daily,
weekly and monthly counts from npm's public API. No account and no key.

## What it adds

One read-only tool, `terz_check_package`. It sends one public package name to api.npmjs.org and
returns three counts. A count npm could not give comes back as no reading, never as 0.

Use it for packages you publish, maintain or are authorized to report on. The package name is
sent to npm, so never ask it about a private one.

## Try it

- "How many times was left-pad downloaded this week?"
- "Compare last month's downloads for my packages @acme/core and @acme/cli."
- "Is my package's last day in line with its weekly average?"

## Install

Needs Node.js 22 or newer.

- **Claude Code:** `/plugin marketplace add terzdev/terz-plugin`, then `/plugin install terz@terz`
- **Gemini CLI:** `gemini extensions install https://github.com/terzdev/terz-plugin`
- **Antigravity:** `agy plugin install https://github.com/terzdev/terz-plugin`
- **Cursor:** `git clone https://github.com/terzdev/terz-plugin "$HOME/.cursor/plugins/local/terz"`, then restart Cursor. On Windows, run it in PowerShell.
- **Any other MCP client:** set the command to `npx` and the arguments to `-y terz-cli@0.4.4 mcp`.

The same repository is also at https://gitlab.com/getterz/terz-plugin. If GitHub is unreachable, use
that address in the Claude Code, Gemini CLI or Cursor command. Antigravity only installs from GitHub
addresses, so download it first: `git clone https://gitlab.com/getterz/terz-plugin`, then
`agy plugin install ./terz-plugin`.

## What runs

In Claude Code and Gemini CLI, the plugin runs `server/terz-mcp.mjs` from this repository with your
own Node.js. Nothing is downloaded when it starts. In Antigravity and Cursor, the same tool comes
from npm (`npx -y terz-cli@0.4.4 mcp`). It speaks MCP over stdio. Once running, the only address it
calls is api.npmjs.org.

## If something goes wrong

- **The tool does not appear:** check that `node --version` says 22 or newer, then restart your assistant.
- **"not_found":** npm has no public package by that name. Check the spelling and the scope.
- **"rate_limited":** npm asked for a pause. Try again in about a minute.
- **"unavailable":** npm could not be reached. Check your connection or proxy.

## Privacy and support

The plugin sends the package name to api.npmjs.org and nothing to Terz. It keeps no package names
or counts on disk.
Privacy policy: https://app.terz.dev/privacy. Questions and security reports: support@terz.dev.

## The whole picture

The plugin covers npm downloads. Terz itself reads 12 registries and keeps your adoption history
on one page, on your own machine or hosted at app.terz.dev. See https://terz.dev.

## License

Everything in this repository, the server in `server/` included, is Apache-2.0. `terz-cli`, the full
Terz command line on npm, is separate: source-available under the Terz License, free to run for
packages you publish, maintain or are authorized to report on. See https://terz.dev.

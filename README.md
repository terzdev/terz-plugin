# Terz plugin

Download counts for the npm packages you maintain, in your assistant.

Ask "how many times was my package downloaded this week?" and your assistant reads the daily,
weekly and monthly counts from npm's public API. No account and no key.

## What it adds

One read-only tool, `terz_check_package`. It sends one public package name to api.npmjs.org and
returns three counts. A count npm could not give comes back as no reading, never as 0.

Use it for packages you publish, maintain or are authorized to report on. The package name is
sent to npm, so never ask it about a private one.

## Install

Needs Node.js 22 or newer.

- **Claude Code:** `/plugin marketplace add terzdev/terz-plugin`, then `/plugin install terz@terz`
- **Gemini CLI:** `gemini extensions install https://github.com/terzdev/terz-plugin`
- **Antigravity:** `agy plugin install https://github.com/terzdev/terz-plugin`
- **Cursor:** `git clone https://github.com/terzdev/terz-plugin "$HOME/.cursor/plugins/local/terz"`, then restart Cursor. On Windows, run it in PowerShell.
- **Any other MCP client:** set the command to `npx` and the arguments to `-y terz-cli@0.4.3 mcp`.

The same repository is also at https://gitlab.com/getterz/terz-plugin. If GitHub is unreachable, use
that address in the Claude Code, Gemini CLI or Cursor command. Antigravity only installs from GitHub
addresses, so download it first: `git clone https://gitlab.com/getterz/terz-plugin`, then
`agy plugin install ./terz-plugin`.

## What runs

The plugin starts `terz-cli` from npm (`npx -y terz-cli@0.4.3 mcp`). It speaks MCP over stdio. Once
running, the only address it calls is api.npmjs.org.

## The whole picture

The plugin covers npm downloads. Terz itself reads 12 registries and keeps your adoption history
on one page, on your own machine or hosted at app.terz.dev. See https://terz.dev.

## License

This repository (manifests, instructions and the launcher) is Apache-2.0. `terz-cli`, the server
it starts, is source-available under the Terz License, free to run for packages you publish,
maintain or are authorized to report on. See https://terz.dev.

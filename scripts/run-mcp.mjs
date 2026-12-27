#!/usr/bin/env node
// Starts `terz mcp` from npm and gets out of the way: stdin, stdout and stderr pass straight
// through, so stdout carries only the server's JSON-RPC frames.
//
// Why not run `npx` directly: on Windows npx is a .cmd file, and Node refuses to spawn one without
// a shell. This finds npm's own npx-cli.js next to the running node and runs it with that node, so
// no shell is ever involved on any platform.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

const PACKAGE = "terz-cli@0.4.2";

function npxCli() {
  const bin = dirname(process.execPath);
  const candidates = [
    join(bin, "node_modules", "npm", "bin", "npx-cli.js"), // Windows installer layout
    join(bin, "..", "lib", "node_modules", "npm", "bin", "npx-cli.js"), // macOS and Linux layout
  ];
  return candidates.find(existsSync);
}

const cli = npxCli();
const [command, args] = cli
  ? [process.execPath, [cli, "-y", PACKAGE, "mcp"]]
  : ["npx", ["-y", PACKAGE, "mcp"]];

const child = spawn(command, args, { stdio: "inherit", shell: false, windowsHide: true });
child.on("error", error => {
  process.stderr.write(`terz: could not start ${PACKAGE} (${error.message}). Needs Node.js 22 or newer.\n`);
  process.exit(1);
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));

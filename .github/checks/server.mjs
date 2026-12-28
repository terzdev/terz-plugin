// Starts the server the way Claude Code and Gemini CLI do, and asks for its version and tool.
// Looks up no package, so it needs no network. Prints only its own words, never the server's.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const json = file => JSON.parse(readFileSync(`${root}/${file}`, "utf8"));
const protocolVersion = "2025-11-25";

async function check(manifest, folder, version) {
  const { command, args } = json(manifest).mcpServers.terz;
  if (command !== "node" || args.length !== 1 || args[0] !== folder + "/server/terz-mcp.mjs")
    throw new Error("does not start the bundled server");

  const server = spawn(command, [args[0].replace(folder, root)], { cwd: tmpdir(), stdio: ["pipe", "pipe", "ignore"] });
  const timer = setTimeout(() => server.kill("SIGKILL"), 10_000);
  const exit = new Promise(resolve => server.on("error", () => resolve("no start")).on("close", resolve));
  server.stdin.on("error", () => {});
  const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]();
  const send = frame => server.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n");
  // Like a real client, reads each answer before it goes on, with the server's input still open.
  const ask = async frame => {
    send(frame);
    const { value } = await lines.next();
    let reply;
    try { reply = JSON.parse(value); } catch {}
    if (reply?.id !== frame.id || !reply.result) throw new Error(`gave no good answer to ${frame.method}`);
    return reply.result;
  };
  try {
    const hello = await ask({ id: 1, method: "initialize", params: { protocolVersion, capabilities: {}, clientInfo: { name: "check", version: "1" } } });
    if (hello.protocolVersion !== protocolVersion || !hello.capabilities?.tools) throw new Error("does not offer tools");
    if (hello.serverInfo?.version !== version) throw new Error(`does not start version ${version}`);
    send({ method: "notifications/initialized" });
    const { tools } = await ask({ id: 2, method: "tools/list" });
    if (tools?.length !== 1 || tools[0].name !== "terz_check_package") throw new Error("does not list exactly its one tool");
    server.stdin.end();
    if (await exit !== 0) throw new Error("does not stop cleanly");
  } finally {
    clearTimeout(timer);
    server.kill("SIGKILL");
  }
}

for (const [manifest, folder, versioned] of [
  [".mcp.json", "${CLAUDE_PLUGIN_ROOT}", ".claude-plugin/plugin.json"],
  ["gemini-extension.json", "${extensionPath}", "gemini-extension.json"],
]) {
  try {
    const { version } = json(versioned);
    await check(manifest, folder, version);
    console.log(`server: ${manifest} starts version ${version}.`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`server: ${manifest} ${error.message}`);
  }
}

// Starts the server the way Claude Code and Gemini CLI do, and asks for its version and tool.
// Looks up no package, so it needs no network. Prints only its own words, never the server's.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const root = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const json = file => JSON.parse(readFileSync(`${root}/${file}`, "utf8"));
const protocolVersion = "2025-11-25";
class Problem extends Error {}

async function check(manifest, folder, version) {
  // Exactly this and nothing more: another setting, such as env, would change what a client starts.
  if (!isDeepStrictEqual(json(manifest).mcpServers, { terz: { command: "node", args: [folder + "/server/terz-mcp.mjs"] } }))
    throw new Problem("does not start the bundled server");

  const server = spawn("node", [root + "/server/terz-mcp.mjs"], { cwd: tmpdir(), stdio: ["pipe", "pipe", "ignore"] });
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
    if (reply?.jsonrpc !== "2.0" || reply.id !== frame.id || !reply.result || reply.error) throw new Problem(`gave no good answer to ${frame.method}`);
    return reply.result;
  };
  try {
    const hello = await ask({ id: 1, method: "initialize", params: { protocolVersion, capabilities: {}, clientInfo: { name: "check", version: "1" } } });
    if (hello.protocolVersion !== protocolVersion || !hello.capabilities?.tools) throw new Problem("does not offer tools");
    if (hello.serverInfo?.version !== version) throw new Problem("does not start the version it declares");
    send({ method: "notifications/initialized" });
    const { tools } = await ask({ id: 2, method: "tools/list" });
    if (tools?.length !== 1 || tools[0].name !== "terz_check_package") throw new Problem("does not list exactly its one tool");
    if (!isDeepStrictEqual(tools[0].inputSchema?.required, ["package"])) throw new Problem("does not say what its tool needs");
    server.stdin.end();
    if (await exit !== 0) throw new Problem("does not stop cleanly");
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
    console.log(`server: ${manifest} starts the version it declares.`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`server: ${manifest} ${error instanceof Problem ? error.message : "could not be checked"}`);
  }
}

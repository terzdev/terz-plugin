// Starts the server exactly as each manifest that ships it says, and asks for its version and tool.
// Looks up no package, so it needs no network. Run it from anywhere: node .github/checks/server.mjs
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const json = file => JSON.parse(readFileSync(root + file, "utf8"));
const { version } = json(".claude-plugin/plugin.json");
const frames = [
  { id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "check", version: "1" } } },
  { method: "notifications/initialized" },
  { id: 2, method: "tools/list" },
].map(frame => JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n").join("");

function problem(manifest) {
  const { command, args } = json(manifest).mcpServers.terz;
  const run = spawnSync(command, args.map(arg => arg.replace(/\$\{(CLAUDE_PLUGIN_ROOT|extensionPath)\}\//, root)), {
    input: frames, encoding: "utf8", timeout: 20_000,
  });
  if (run.error) return run.error.message;
  if (run.status !== 0) return `exited with ${run.status ?? run.signal}: ${run.stderr.slice(0, 500)}`;
  let replies;
  try { replies = run.stdout.trim().split("\n").map(line => JSON.parse(line)); } catch { return "did not answer in JSON"; }
  const found = replies.find(reply => reply.id === 1)?.result?.serverInfo?.version;
  if (found !== version) return `says version ${found}, the plugin is ${version}`;
  const tools = replies.find(reply => reply.id === 2)?.result?.tools?.map(tool => tool.name).join();
  if (tools !== "terz_check_package") return `lists these tools: ${tools}`;
}

for (const manifest of [".mcp.json", "gemini-extension.json"]) {
  const found = problem(manifest);
  if (found) process.exitCode = 1;
  console.log(`server: ${manifest} ${found ?? `starts version ${version}.`}`);
}

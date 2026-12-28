// Terz MCP server 0.4.4: npm download counts over stdio. The only host it calls is api.npmjs.org.
// Copyright 2026 RADLAB LLC. SPDX-License-Identifier: Apache-2.0
// Generated from the Terz source at 6291599fbf93e1805e1153d9035a8bcd5f155be6. Do not edit by hand.

// ../core/src/npm-limits.ts
var REGISTRY_BODY_BYTES = 2 * 1024 * 1024;
var FETCH_TIMEOUT_MS = 15000;
var NPM_NAME = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

// src/errors.ts
class Refusal extends Error {
}

// src/mcp-http.ts
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIP } from "node:net";
var HOST = "api.npmjs.org";
var ADDRESS_MS = 3000;
var network = {
  async resolve(host) {
    const answers = await lookup(host, { all: true });
    return answers.map((answer) => answer.address);
  },
  get(options) {
    return new Promise((resolve, reject) => {
      get(options, resolve).on("error", reject);
    });
  }
};
var blocked = new BlockList;
for (const [base, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3]
])
  blocked.addSubnet(base, prefix);
var globalV6 = new BlockList;
globalV6.addSubnet("2000::", 3, "ipv6");
blocked.addSubnet("2001::", 23, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
blocked.addSubnet("3fff::", 20, "ipv6");
function publicAddress(ip) {
  const family = isIP(ip);
  if (family === 4)
    return !blocked.check(ip);
  return family === 6 && !ip.includes("%") && globalV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}
var unavailable = { status: "unavailable", value: null };
async function count(response, name) {
  if (response.statusCode === 404)
    return { status: "not_found", value: null };
  if (response.statusCode === 429)
    return { status: "rate_limited", value: null };
  if (response.statusCode !== 200)
    return unavailable;
  if (Number(response.headers["content-length"]) > REGISTRY_BODY_BYTES)
    return unavailable;
  const chunks = [];
  let size = 0;
  for await (const chunk of response) {
    if (!Buffer.isBuffer(chunk))
      return unavailable;
    size += chunk.length;
    if (size > REGISTRY_BODY_BYTES)
      return unavailable;
    chunks.push(chunk);
  }
  const body = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
  const data = JSON.parse(body);
  if (!data || typeof data !== "object" || !("package" in data) || data.package !== name)
    return unavailable;
  if (!("downloads" in data) || typeof data.downloads !== "number")
    return unavailable;
  if (!Number.isSafeInteger(data.downloads) || data.downloads < 0)
    return unavailable;
  return { status: "ok", value: data.downloads };
}
async function readPoint(name, period, version, signal, io = network, addressMs = ADDRESS_MS) {
  let response;
  const close = () => response?.destroy();
  try {
    signal.throwIfAborted();
    const addresses = await io.resolve(HOST);
    if (signal.aborted || !addresses.length || !addresses.every(publicAddress))
      return unavailable;
    for (const [index, address] of addresses.entries()) {
      const attempt = new AbortController;
      const last = index === addresses.length - 1;
      const timer = last ? undefined : setTimeout(() => attempt.abort(), addressMs);
      try {
        response = await io.get({
          hostname: address,
          servername: HOST,
          rejectUnauthorized: true,
          agent: false,
          signal: AbortSignal.any([signal, attempt.signal]),
          path: "/downloads/point/" + period + "/" + encodeURIComponent(name),
          headers: { host: HOST, "user-agent": "terz/" + version + " (+https://terz.dev)" }
        });
        break;
      } catch (error) {
        if (last || signal.aborted)
          throw error;
      } finally {
        clearTimeout(timer);
      }
    }
    if (!response || signal.aborted)
      return unavailable;
    signal.addEventListener("abort", close, { once: true });
    return await count(response, name);
  } catch {
    return unavailable;
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}

// src/mcp-lookup.ts
import { setTimeout as delay } from "node:timers/promises";
var CACHE_MS = 5 * 60000;
var MAX_PACKAGES = 256;
var REQUEST_GAP_MS = 250;
var RATE_LIMIT_PAUSE_MS = 60000;
var IN_FLIGHT = 4;
var periods = [
  ["downloads_day", "last-day"],
  ["downloads_week", "last-week"],
  ["downloads_month", "last-month"]
];
function empty(name, status) {
  const missing = { status, value: null };
  return {
    registry: "npm",
    package: name,
    downloads_day: missing,
    downloads_week: missing,
    downloads_month: missing
  };
}
function createLookup(read, options = {}) {
  const now = options.now ?? (() => performance.now());
  const wait = options.wait ?? ((ms, signal) => delay(ms, undefined, { signal }));
  const cacheMs = options.cacheMs ?? CACHE_MS;
  const cache = new Map;
  function forget(name) {
    clearTimeout(cache.get(name)?.timer);
    cache.delete(name);
  }
  let nextRequest = 0;
  let limitedUntil = 0;
  let queued = 0;
  let tail = Promise.resolve();
  async function point(name, period, signal) {
    const pause = nextRequest - now();
    if (pause > 0)
      await wait(pause, signal);
    signal.throwIfAborted();
    nextRequest = now() + REQUEST_GAP_MS;
    return read(name, period, signal);
  }
  return async (name, caller) => {
    const hit = cache.get(name);
    if (hit && hit.expires > now())
      return hit.report;
    forget(name);
    if (now() < limitedUntil)
      return empty(name, "rate_limited");
    if (queued >= IN_FLIGHT)
      return empty(name, "budget_exhausted");
    queued++;
    const turn = tail;
    let release;
    tail = new Promise((resolve) => {
      release = resolve;
    });
    try {
      const cancelled = new Promise((resolve) => {
        if (caller.aborted)
          resolve(false);
        caller.addEventListener("abort", () => resolve(false), { once: true });
      });
      if (!await Promise.race([turn.then(() => true), cancelled]))
        return empty(name, "unavailable");
      const ahead = cache.get(name);
      if (ahead && ahead.expires > now())
        return ahead.report;
      if (now() < limitedUntil)
        return empty(name, "rate_limited");
      return await readAll(name, caller);
    } finally {
      queued--;
      turn.then(release);
    }
  };
  async function readAll(name, caller) {
    const report = empty(name, "unavailable");
    const deadline = new AbortController;
    const timer = setTimeout(() => deadline.abort(), options.timeoutMs ?? FETCH_TIMEOUT_MS);
    const signal = AbortSignal.any([caller, deadline.signal]);
    const stopped = new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve(null), { once: true });
    });
    try {
      for (const [metric, period] of periods) {
        if (signal.aborted)
          break;
        if (now() < limitedUntil) {
          report[metric] = { status: "rate_limited", value: null };
          continue;
        }
        const reading = await Promise.race([point(name, period, signal), stopped]);
        if (!reading || signal.aborted)
          break;
        report[metric] = reading;
        if (reading.status === "rate_limited")
          limitedUntil = now() + RATE_LIMIT_PAUSE_MS;
      }
      if (periods.every(([metric]) => report[metric].status === "ok")) {
        const oldest = cache.keys().next();
        if (cache.size >= MAX_PACKAGES && !oldest.done)
          forget(oldest.value);
        forget(name);
        const timer2 = setTimeout(() => cache.delete(name), cacheMs).unref();
        cache.set(name, { report, expires: now() + cacheMs, timer: timer2 });
      }
    } catch {} finally {
      clearTimeout(timer);
      deadline.abort();
    }
    return report;
  }
}

// src/mcp.ts
var PROTOCOL = "2025-11-25";
var MAX_FRAME = 64 * 1024;
var MAX_NAME = 214;
var CLOSE_GRACE_MS = 5000;
var tool = {
  name: "terz_check_package",
  title: "Check npm downloads",
  description: "Send one public package name to api.npmjs.org for daily, weekly and monthly download counts. " + "Use only for packages you maintain or are authorized to measure. Never send private names.",
  inputSchema: {
    type: "object",
    properties: { package: { type: "string", maxLength: MAX_NAME, pattern: NPM_NAME.source } },
    required: ["package"],
    additionalProperties: false
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }
};
function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function validId(value) {
  return typeof value === "string" || typeof value === "number" && Number.isSafeInteger(value);
}
function packageName(params) {
  const args = params.arguments;
  if (params.name !== tool.name || !object(args) || Object.keys(args).length !== 1)
    return null;
  const name = args.package;
  if (typeof name !== "string" || name.length > MAX_NAME || !NPM_NAME.test(name))
    return null;
  return name;
}
async function* frames(input) {
  const buffer = Buffer.alloc(MAX_FRAME);
  let used = 0;
  for await (const chunk of input) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    let start = 0;
    while (start < bytes.length) {
      const newline = bytes.indexOf(10, start);
      const end = newline < 0 ? bytes.length : newline;
      const length = end - start;
      if (used + length <= MAX_FRAME)
        bytes.copy(buffer, used, start, end);
      used += length;
      if (newline < 0)
        break;
      yield used > MAX_FRAME ? null : buffer.subarray(0, used);
      used = 0;
      start = end + 1;
    }
  }
  if (used)
    yield null;
}

class Session {
  input;
  output;
  version;
  lookup;
  graceMs;
  state = "new";
  active = new Map;
  disconnected = false;
  closing = false;
  constructor(input, output, version, lookup2, graceMs) {
    this.input = input;
    this.output = output;
    this.version = version;
    this.lookup = lookup2;
    this.graceMs = graceMs;
  }
  disconnect = () => {
    this.disconnected = true;
    for (const pending of this.active.values())
      pending.controller.abort();
    this.input.destroy();
  };
  send(id, payload) {
    const line = JSON.stringify({ jsonrpc: "2.0", id, ...payload }) + `
`;
    return new Promise((resolve, reject) => {
      this.output.write(line, (error) => error ? reject(error) : resolve());
    });
  }
  error(id, code, message) {
    return this.send(id, { error: { code, message } });
  }
  async accept(frame) {
    if (!frame)
      return this.error(null, -32600, "Invalid frame");
    let request;
    try {
      request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame));
    } catch {
      return this.error(null, -32700, "Parse error");
    }
    if (!object(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string" || "result" in request || "error" in request) {
      return this.error(null, -32600, "Invalid request");
    }
    const { id, method } = request;
    const params = request.params === undefined ? {} : request.params;
    if (id === undefined) {
      if (object(params))
        await this.notify(method, params);
      return;
    }
    if (!validId(id) || this.active.has(id))
      return this.error(null, -32600, "Invalid request");
    if (!object(params))
      return this.error(id, -32602, "Invalid parameters");
    if (method === "ping")
      return this.send(id, { result: {} });
    if (method === "initialize")
      return this.initialize(id, params);
    if (this.state !== "ready")
      return this.error(id, -32002, "Server not initialized");
    if (method === "tools/list")
      return this.send(id, { result: { tools: [tool] } });
    if (method !== "tools/call")
      return this.error(id, -32601, "Method not found");
    const name = packageName(params);
    if (!name)
      return this.error(id, -32602, "Expected one public npm package name");
    if (this.active.size >= IN_FLIGHT)
      return this.answer(id, empty(name, "budget_exhausted"));
    const controller = new AbortController;
    const done = this.check(id, name, controller.signal).catch(this.disconnect).finally(() => {
      this.active.delete(id);
    });
    this.active.set(id, { id, controller, done });
  }
  initialize(id, params) {
    if (this.state !== "new")
      return this.error(id, -32600, "Already initialized");
    const info = params.clientInfo;
    if (!object(info) || typeof info.name !== "string" || typeof info.version !== "string" || typeof params.protocolVersion !== "string" || !object(params.capabilities)) {
      return this.error(id, -32602, "Invalid initialization");
    }
    this.state = "starting";
    return this.send(id, { result: {
      protocolVersion: PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: { name: "terz", version: this.version }
    } });
  }
  async notify(method, params) {
    if (method === "notifications/initialized" && this.state === "starting")
      this.state = "ready";
    const pending = method === "notifications/cancelled" && validId(params.requestId) ? this.active.get(params.requestId) : undefined;
    if (pending) {
      pending.controller.abort();
      await pending.done;
    }
  }
  async check(id, name, signal) {
    const report = await this.lookup(name, signal);
    if (signal.aborted && (!this.closing || this.disconnected))
      return;
    return this.answer(id, report);
  }
  answer(id, report) {
    const content = [{ type: "text", text: JSON.stringify(report) }];
    return this.send(id, { result: { content, structuredContent: report } });
  }
  async run() {
    this.output.on("error", this.disconnect);
    this.output.on("close", this.disconnect);
    try {
      for await (const frame of frames(this.input)) {
        if (this.disconnected)
          break;
        await this.accept(frame);
      }
    } catch {
      this.disconnect();
    } finally {
      const grace = setTimeout(() => {
        this.closing = true;
        for (const pending of this.active.values())
          pending.controller.abort();
      }, this.graceMs);
      await Promise.all([...this.active.values()].map((pending) => pending.done));
      clearTimeout(grace);
      this.output.off("error", this.disconnect);
      this.output.off("close", this.disconnect);
    }
    if (this.disconnected)
      throw new Refusal("MCP transport closed.");
  }
}
async function runMcp(input, output, version, lookup2 = createLookup((name, period, signal) => readPoint(name, period, version, signal)), graceMs = CLOSE_GRACE_MS) {
  await new Session(input, output, version, lookup2, graceMs).run();
}

// src/mcp-standalone.ts
var code = await runMcp(process.stdin, process.stdout, "0.4.4").then(() => 0, () => 1);
process.exit(code);

import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";

const routerBase = (process.env.SMOKE_ROUTER_BASE_URL ?? "http://127.0.0.1:18902").replace(/\/$/, "");
const webBase = (process.env.SMOKE_WEB_BASE_URL ?? "http://127.0.0.1:3018").replace(/\/$/, "");
const appDir = join(process.cwd(), "web", "src", "app");
const routerAdminExpect = (process.env.SMOKE_ROUTER_ADMIN_EXPECT ?? "200")
  .split(",")
  .map((status) => Number.parseInt(status.trim(), 10))
  .filter(Number.isFinite);

const dynamicSamples = new Map([
  ["[slug]", "brave-new-world-blockchain-ai"],
  ["[id]", "smoke"],
  ["[dataset]", "sample"],
  ["[...all]", "session"],
  ["[...path]", "health"],
  ["[[...path]]", ""],
]);

const routeOverrides = new Map([
  ["/api/dflow/[...path]", "/api/dflow/status"],
  ["/api/jupiter/[...path]", "/api/jupiter/status"],
  ["/api/solana/data/[[...path]]", "/api/solana/data"],
  ["/api/x402/zk/[...path]", "/api/x402/zk/v1/models"],
  ["/api/xai/[...path]", "/api/xai/capabilities"],
  ["/api/zk/[...path]", "/api/zk/health"],
  ["/datasets/self-hosted/[dataset]", "/datasets/self-hosted/sample"],
]);

const apiExpectedStatuses = new Map([
  ["/api/auth/google/url", [200, 503]],
]);

const routerChecks = [
  { method: "GET", path: "/health", expect: [200] },
  { method: "GET", path: "/v1/models", expect: [200] },
  { method: "GET", path: "/models", expect: [200] },
  { method: "GET", path: "/stats", expect: [200] },
  { method: "GET", path: "/config", expect: [200] },
  { method: "POST", path: "/reload-config", expect: [200] },
  { method: "GET", path: "/v1/relay/zk", expect: [200] },
  { method: "GET", path: "/relay/zk", expect: [200] },
  { method: "GET", path: "/v1/zk", expect: [200] },
  {
    method: "GET",
    path: "/v1/zk/nullifier/0000000000000000000000000000000000000000000000000000000000000000",
    expect: [200],
  },
  { method: "GET", path: "/v1/mode-aliases", expect: [200] },
  { method: "GET", path: "/v1/xai/capabilities", expect: [401] },
  { method: "POST", path: "/v1/chat/completions", body: {}, expect: [400] },
  { method: "GET", path: "/v1/admin/status", authEnv: "CLAWDROUTER_ADMIN_SECRET", expect: routerAdminExpect },
];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(fullPath)));
    if (entry.isFile() && /^(page|route)\.(ts|tsx)$/.test(entry.name)) files.push(fullPath);
  }
  return files;
}

function normalizeRoute(file) {
  const parts = relative(appDir, file).split(sep);
  const kind = parts.pop();
  if (!kind) return null;
  const routeParts = parts.flatMap((part) => {
    const sample = dynamicSamples.get(part);
    if (sample === undefined) return [part];
    return sample ? [sample] : [];
  });
  const pattern = `/${parts.join("/")}` || "/";
  return routeOverrides.get(pattern) ?? `/${routeParts.join("/")}`.replace(/\/+/g, "/");
}

function isApiRoute(path) {
  return path === "/api" || path.startsWith("/api/");
}

function expectedWebStatuses(path) {
  if (path === "/auth/callback") return [200, 307, 308];
  if (path === "/auth/redirect") return [200, 307, 308];
  if (path === "/api/auth/google/url") return [200, 503];
  if (path.startsWith("/api/")) return null;
  return [200, 307, 308, 401, 404];
}

async function probe(base, check) {
  const headers = new Headers();
  if (check.body !== undefined) headers.set("content-type", "application/json");
  if (check.authEnv && process.env[check.authEnv]) headers.set("authorization", `Bearer ${process.env[check.authEnv]}`);
  const start = performance.now();
  let response;
  try {
    response = await fetch(`${base}${check.path}`, {
      method: check.method,
      redirect: "manual",
      headers,
      body: check.body === undefined ? undefined : JSON.stringify(check.body),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    return { ...check, ok: false, error: err instanceof Error ? err.message : String(err), ms: performance.now() - start };
  }
  const ms = performance.now() - start;
  const expected = check.expect;
  const ok = expected ? expected.includes(response.status) : response.status < 500;
  return { ...check, ok, status: response.status, ms };
}

function summarize(name, results) {
  const failures = results.filter((result) => !result.ok);
  console.log(`${name}: ${results.length - failures.length}/${results.length} passed`);
  for (const result of results) {
    const ms = `${Math.round(result.ms)}ms`.padStart(6);
    const status = result.status ?? "ERR";
    const marker = result.ok ? "ok " : "bad";
    console.log(`  ${marker} ${String(status).padEnd(3)} ${ms} ${result.method} ${result.path}${result.error ? ` (${result.error})` : ""}`);
  }
  return failures;
}

const routeFiles = await walk(appDir);
const webChecks = [...new Set(routeFiles.map(normalizeRoute).filter(Boolean))]
  .sort()
  .map((path) => ({
    method: "GET",
    path,
    expect: isApiRoute(path) ? apiExpectedStatuses.get(path) : expectedWebStatuses(path),
  }));

const routerResults = [];
for (const check of routerChecks) routerResults.push(await probe(routerBase, check));

const webResults = [];
for (const check of webChecks) webResults.push(await probe(webBase, check));

const failures = [...summarize("router", routerResults), ...summarize("web", webResults)];
if (failures.length > 0) {
  console.error(`Smoke failed: ${failures.length} failing route(s)`);
  process.exit(1);
}

console.log("Smoke passed");

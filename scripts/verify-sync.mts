import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { CHECKOUT_PLANS, getPlan } from "../src/lib/plans";

// Nessuna connessione esterna. Usiamo l'SDK installato, simulando solo HTTP.
process.env.SUPABASE_URL = "http://127.0.0.1:3000";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const key = { ...publicKey.export({ format: "jwk" }), kid: "local" };
let ready = false;
let refused = false;
const requests: string[] = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/jwks.json")) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    ready = true;
    return Response.json({ keys: [key] });
  }
  const method = init?.method || "GET";
  requests.push(method + " " + url.pathname);
  if (refused && method === "POST") return Response.json({ message: "test" }, { status: 400 });
  assert.equal(url.searchParams.get("user_id"), "eq.owner");
  assert.ok(url.searchParams.has("select"));
  if (url.searchParams.get("workspace_id")) assert.equal(url.searchParams.get("status"), "eq.todo");
  const count = url.pathname.endsWith("/pages") && url.searchParams.get("offset") === "0" ? 1000 : 1;
  return Response.json(Array.from({ length: count }, (_, id) => ({ id: String(id) })));
};
const db = await import("../src/lib/server/db");
const auth = await import("../src/lib/server/auth");
const { getSupabase, createAuthClient } = await import("../src/lib/server/supabase");
await auth.ensureJwksReady();
assert.ok(ready);
assert.notEqual(getSupabase(), createAuthClient());
assert.notEqual(createAuthClient(), createAuthClient());
assert.equal((await db.listPages("owner")).length, 1001);
for (const list of [db.listAllTasks, db.listGoals, db.listIdeas]) {
  assert.equal((await list("owner")).length, 1);
}
assert.equal((await db.listTasks({ userId: "owner", workspaceId: "personal", status: "todo", limit: 100000 })).length, 1);
refused = true;
await assert.rejects(() => db.replaceGoals("owner", [{ id: "new", title: "Test" }]));
assert.ok(!requests.some((r) => r.startsWith("DELETE")));
console.log("OK Supabase, paginazione, sessioni isolate e scrittura rifiutata");

const { NextRequest } = await import("next/server");
const { POST: recover } = await import("../src/app/api/auth/recovery/route");
const recoveryUrl = process.env.SUPABASE_URL + "/api/auth/recovery";
const recovery = (payload: object, cookie = "") => recover(new NextRequest(recoveryUrl, {
  method: "POST", headers: { cookie }, body: JSON.stringify(payload),
}));
const calls: string[] = [];
globalThis.fetch = async (input, init) => {
  const path = new URL(String(input)).pathname;
  calls.push(init?.method + " " + path);
  if (path.endsWith("/recover")) return Response.json({});
  if (path.endsWith("/token")) return Response.json({
    access_token: "mock", refresh_token: "mock", expires_in: 3600,
    token_type: "bearer", user: { id: "owner", aud: "authenticated" },
  });
  return Response.json({ id: "owner", aud: "authenticated" });
};
const reset = { code: "local", password: "example-only" };
assert.equal((await recovery(reset)).status, 400);
const start = await recovery({ email: "example@example.invalid" });
assert.equal(start.status, 200);
const cookie = start.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie);
assert.equal((await recovery(reset, cookie)).status, 200);
assert.ok(calls.includes("PUT /auth/v1/user"));
console.log("OK recupero password con sessione temporanea");

const store = new Map<string, string>([["user", JSON.stringify({ id: "owner" })], ["token", "test"]]);
Object.defineProperty(globalThis, "window", { value: {} });
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, value),
  removeItem: (key: string) => store.delete(key),
} });
const { PageSync } = await import("../src/lib/pageSync");
const { localKey, logout } = await import("../src/lib/api");
requests.length = 0;
let pause: (() => void) | undefined;
globalThis.fetch = async (input, init) => {
  requests.push(init?.method + " " + input);
  if (init?.method === "PUT") await new Promise<void>((resolve) => { pause = resolve; });
  return Response.json({}, { status: refused ? 503 : 200 });
};
const server = [{ id: "first" }, { id: "second" }];
const sync = new PageSync("owner", server);
sync.stage(server);
await sync.flush();
assert.equal(requests.length, 0);
sync.stage([server[0]]);
await sync.flush();
assert.equal(sync.remaining, 1);
assert.deepEqual(requests, ["DELETE /api/resources/pages/second"]);
const resumed = new PageSync("owner", server);
assert.deepEqual(resumed.restore(), [server[0]]);
refused = false;
await resumed.flush();
assert.equal(resumed.remaining, 0);
resumed.stage([{ id: "first", label: "A" }]);
const slow = resumed.flush();
resumed.stage([{ id: "first", label: "B" }]);
assert.equal(resumed.flush(), slow);
pause!();
await slow;
assert.equal(resumed.remaining, 1);
assert.equal(new PageSync("owner", server).restore()[0].label, "B");
store.set("user", JSON.stringify({ id: "other" }));
assert.equal(localKey("tasks"), "tasks:other");
const before = requests.length;
await resumed.flush();
assert.equal(requests.length, before);
assert.deepEqual(new PageSync("other", []).restore(), []);
store.set("refreshToken", "test");
await logout();
assert.ok(!store.has("refreshToken"));
assert.equal(localKey("taskly_pages_v1"), "taskly_pages_v1");
console.log("OK recupero dopo errore, modifiche concorrenti, cambio account e logout");

assert.equal(CHECKOUT_PLANS.pro_yearly.interval, "year");
assert.equal(CHECKOUT_PLANS.team_yearly.interval, "year");
assert.equal(CHECKOUT_PLANS.pro_yearly.cents, 5748);
assert.equal(CHECKOUT_PLANS.team_yearly.cents, 14388);
assert.equal(getPlan({ planId: "team_yearly", status: "active" }).name, "Business");
assert.equal(getPlan({ planId: "team_yearly", status: "past_due" }).maxMembers, 10);
assert.equal(getPlan({ planId: "pro_monthly", status: "canceled" }).name, "Starter");
console.log("OK periodi, importi e abbonamenti annullati");

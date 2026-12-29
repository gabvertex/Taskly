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
const { POST: register } = await import("../src/app/api/auth/register/route");
const { POST: login } = await import("../src/app/api/auth/login/route");
const { POST: confirm } = await import("../src/app/api/auth/confirm/route");
const authPost = (fields: object) => new NextRequest("https://example.invalid/api/auth/confirm", {
  method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(fields),
});
const signup = { name:"New", email:"new@example.invalid", password:"example-only" };
const verification = { action:"confirm", tokenHash:"a".repeat(56) };
let wasVerified = false;
let sentEmails = 0;
globalThis.fetch = async (input, init) => {
  const path = new URL(String(input)).pathname;
  const body = JSON.parse(String(init?.body || "{}"));
  if (path.endsWith("/signup")) return Response.json({ id:"pending", email:body.email });
  if (path.endsWith("/token")) return Response.json({message:"Email not confirmed", code:"email_not_confirmed"}, {status:400});
  if (path.endsWith("/resend")) {
    assert.equal(body.type,"signup");
    assert.equal(body.email,signup.email);
    sentEmails++;
    return Response.json({});
  }
  if (path.endsWith("/logout")) return new Response(null,{status:204});
  assert.ok(path.endsWith("/verify"));
  assert.equal(body.type,"signup");
  assert.equal(body.token_hash,verification.tokenHash);
  if (wasVerified) return Response.json({message:"Expired",code:"otp_expired"},{status:403});
  wasVerified = true;
  return Response.json({access_token:"test-only",refresh_token:"test-only",expires_in:3600,
    token_type:"bearer",user:{id:"pending",aud:"authenticated",email_confirmed_at:new Date().toISOString()}});
};
assert.equal((await register(authPost({...signup,name:" "}))).status,400);
const pendingSignup = await register(authPost(signup));
assert.equal(pendingSignup.status,201);
assert.equal(pendingSignup.headers.get("set-cookie"),null);
assert.deepEqual(await pendingSignup.json(),{confirmationRequired:true});
const blockedLogin = await login(authPost(signup));
assert.equal(blockedLogin.status,401);
assert.equal((await blockedLogin.json()).code,"email_not_confirmed");
assert.equal((await confirm(authPost({action:"confirm",tokenHash:"bad"}))).status,400);
assert.equal((await confirm(authPost({action:"resend",email:"bad"}))).status,400);
assert.equal((await confirm(authPost({action:"resend",email:signup.email}))).status,200);
assert.equal(sentEmails,1);
assert.equal(wasVerified,false);
const verifiedSignup = await confirm(authPost({...verification,type:"recovery"}));
assert.equal(verifiedSignup.status,200);
assert.equal(verifiedSignup.headers.get("set-cookie"),null);
assert.deepEqual(await verifiedSignup.json(),{ok:true});
assert.equal((await confirm(authPost(verification))).status,400);
console.log("OK registrazione in attesa, accesso bloccato, reinvio e conferma monouso");

const { POST: recover } = await import("../src/app/api/auth/recovery/route");
const recoveryUrl = process.env.SUPABASE_URL + "/api/auth/recovery";
const recovery = (payload: object, cookie = "") => recover(new NextRequest(recoveryUrl, {
  method: "POST", headers: { cookie }, body: JSON.stringify(payload),
}));
const calls: string[] = [];
const testHash = "pkce_" + "a".repeat(56);
let callback = "";
globalThis.fetch = async (input, init) => {
  const path = new URL(String(input)).pathname;
  calls.push((init?.method ?? "GET") + " " + path);
  if (path.endsWith("/verify")) {
    const url = new URL(String(input));
    assert.equal(url.origin, process.env.SUPABASE_URL);
    assert.equal(url.searchParams.get("token"),testHash);
    assert.equal(url.searchParams.get("type"),"recovery");
    assert.equal(init?.redirect,"manual");
    assert.equal(init?.cache,"no-store");
    return Response.redirect(callback || url.searchParams.get("redirect_to") + "?code=local",303);
  }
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
const byHash = {tokenHash:testHash,password:"example-only"};
const beforeHash = calls.length;
assert.equal((await recovery(byHash)).status,400);
assert.equal((await recovery({...byHash,tokenHash:"bad&code=x"},cookie)).status,400);
assert.equal((await recovery({...byHash,password:"short"},cookie)).status,400);
assert.equal(calls.length,beforeHash);
for (callback of ["https://example.invalid/login?code=bad",new URL("/login?error=access_denied&error_code=otp_expired", (await import("../src/lib/site")).APP_URL).href]) {
  assert.equal((await recovery(byHash,cookie)).status,400);
}
assert.equal(calls.length,beforeHash+2);
callback = "";
assert.equal((await recovery(byHash,cookie)).status,200);
assert.deepEqual(calls.slice(-3),["GET /auth/v1/verify","POST /auth/v1/token","PUT /auth/v1/user"]);
console.log("OK recupero con PKCE e verifica solo dopo invio password");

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

const { pageTasks, changePageTasks, toRow, fromRow, dayOffset, rankedTasks } = await import("../src/lib/taskFeed");
const { previewBackup, historyList } = await import("../src/lib/recovery");
const { parsePlan } = await import("../src/lib/dayPlan");
const it = { id: "x", title: "Test", priority: "Alta", status: "doing", deadline: "2026-12-27", links: ["p2"] };
const page = { id: "p1", type: "empty", updatedAt: "rev1", data: { blocks: [
  { id: "b1", type: "tasks-embed", items: [it] },
  { id: "b2", type: "planner-embed", schedule: { tasks: [{ ...it, date: it.deadline }], dailyMeta: { key: true } } },
  { id: "b3", type: "checkbox", content: "Review" },
] } };
const feed = pageTasks([page, { ...page, locked: true }, { ...page, deleted: true }]);
assert.equal(feed.length, 3);
assert.equal(new Set(feed.map(t => t.id)).size, 3);
assert.equal(feed[0].status, "in_progress");
assert.equal(rankedTasks(feed, it.deadline)[0].priority, "high");
assert.equal(dayOffset("2026-12-31", 1), "2027-01-01");
const [changed] = changePageTasks([page], new Map(feed.map(t => [t.id, { ...t, status: "done" }])));
assert.equal(changed.data.blocks[0].items[0].status, "done");
assert.deepEqual(changed.data.blocks[0].items[0].links, it.links);
assert.equal(changed.data.blocks[1].schedule.tasks[0].completed, true);
assert.equal(changed.data.blocks[1].schedule.dailyMeta.key, true);
assert.equal(changed.data.blocks[2].checked, true);
assert.equal(it.status, "doing");
const personal = fromRow({ _id: "local", title: "Review", updatedAt: "rev1", customFields: { taskly: { priority: "urgent", tags: ["Physics"] } } });
assert.equal(toRow(personal).customFields.taskly.priority, "urgent");
assert.deepEqual(fromRow(toRow(personal)).tags, ["Physics"]);
assert.equal(toRow(personal).dueDate, null);
assert.equal(parsePlan(JSON.stringify({tasks:[
  {title:"First",index:0,date:"2026-12-28"}, {title:"Repeat",index:0,date:"2026-12-29"},
  {title:"Unknown",index:30,date:"2026-12-29"}, {title:"Bad date",index:1,date:"2027-02-31"}
]}), "2026-12-27", 2).tasks.length, 1);
assert.throws(() => parsePlan("not JSON", "2026-12-27", 2));
console.log("OK attività unificate, date, aggiornamenti nel blocco di origine e proposte AI");

store.clear();
store.set("user", JSON.stringify({ id: "owner" }));
store.set("token", "test");
let requestCount = 0;
globalThis.fetch = async (input, init) => {
  requestCount++;
  assert.equal(String(input), "/api/tasks/local");
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("if-match"), requestCount === 1 ? "rev1" : "rev2");
  return requestCount === 1 ? Response.json({ updatedAt: "rev2" }) : Response.json({}, { status: 409 });
};
const queue = new PageSync("owner", [personal], "tasks");
queue.stage([{ ...personal, title: "Edit" }]);
await queue.flush();
assert.equal(queue.remaining, 0);
queue.stage([{ ...personal, title: "New" }]);
await queue.flush();
assert.equal(queue.conflicts, 1);
assert.equal(historyList()[0].record.title, "Review");
const restart = new PageSync("owner", [{ ...personal, updatedAt: "rev3" }], "tasks");
restart.restore();
assert.equal(restart.conflicts, 1);
restart.preserveCopies();
const copies = new PageSync("owner", [personal], "tasks").restore();
assert.equal(copies.length, 2);
assert.equal(copies[0].title, "Review");
assert.match(copies[1].title, /New/);
assert.notEqual(copies[1].id, copies[0].id);
assert.equal(previewBackup({ version: "2.0", exportedAt: new Date().toISOString(), server: { pages: [page] },
  local: { taskly_pending_pages_v1: [{ id: "p1", body: JSON.stringify(changed) }] } })[0].record.data.blocks[2].checked, true);
assert.throws(() => previewBackup({}));
console.log("OK revisioni, conflitti, recupero copie e anteprima backup");

const { default: jwt } = await import("jsonwebtoken");
process.env.SUPABASE_JWT_SECRET = "local-test-only";
const token = jwt.sign({ sub:"owner" }, process.env.SUPABASE_JWT_SECRET, { expiresIn: "1m" });
const request = (path, method, data, headers = {}) => new NextRequest("http://localhost/api/" + path, {
  method, headers: { Authorization: "Bearer " + token, ...headers }, body: JSON.stringify(data),
});
const pageRoute = await import("../src/app/api/resources/pages/[id]/route");
let observed = false;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.equal(url.searchParams.get("user_id"), "eq.owner");
  assert.equal(url.searchParams.get("updated_at"), "eq.rev1");
  assert.equal(url.searchParams.get("id"), "eq.p1");
  observed = true;
  return Response.json([]);
};
const stale = await pageRoute.PUT(request("resources/pages/p1","PUT",page,{"If-Match":"rev1"}),{params:Promise.resolve({id:"p1"})});
assert.equal(stale.status,409);
assert.ok(observed);
process.env.NEXT_PUBLIC_ENABLE_CHECKOUT = "false";
const checkout = await import("../src/app/api/billing/checkout/route");
assert.equal((await checkout.POST(request("billing/checkout", "POST", {planId:"pro_yearly"}))).status,503);
console.log("OK scrittura condizionale e interruttore checkout");

const { default: Stripe } = await import("stripe");
const { PRODUCTION_URL } = await import("../src/lib/site");
const { BILLING_EVENTS, verifiedSubscription } = await import("../src/lib/server/billing");
const { POST: webhook } = await import("../src/app/api/billing/webhook/route");
const originRequest = new NextRequest(PRODUCTION_URL + "/api/billing/checkout");
const available = async (req = originRequest) => (await (await checkout.GET(req)).json()).enabled;
const startPlan = (planId: string) => checkout.POST(request("billing/checkout", "POST", { planId }));
const metadata = { app: "taskly", userId: "owner", planId: "pro_monthly" };
const item = { quantity: 1, current_period_end: 2000000000, price: {
  currency: "eur", unit_amount: 599, recurring: { interval: "month", interval_count: 1 },
} };
const sub = {
  id: "sub_demo", customer: "cus_demo", metadata, status: "active", items: { data: [item] },
  cancel_at_period_end: false, cancel_at: null as number | null,
};
const session = { subscription: sub.id, customer: sub.customer, mode: "subscription", metadata, payment_status: "paid" };
let events: string[] = [];
let subscribed: { status?: string; stripeSubscriptionId?: string; currentPeriodEnd?: string; cancelAtPeriodEnd?: boolean } = {};
let params = new URLSearchParams();
let idempotency = "";
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.pathname === "/v1/webhook_endpoints") return Response.json({ data: [{
    status: "enabled", livemode: true, url: PRODUCTION_URL + "/api/billing/webhook", enabled_events: events,
  }] });
  if (url.pathname === "/v1/checkout/sessions") {
    params = new URLSearchParams(String(init?.body));
    idempotency = new Headers(init?.headers).get("idempotency-key") ?? "";
    return Response.json({ url: "https://checkout.stripe.com/demo" });
  }
  if (url.pathname === "/v1/billing_portal/sessions") {
    const form = new URLSearchParams(String(init?.body));
    assert.equal(form.get("customer"), sub.customer);
    assert.equal(new URL(form.get("return_url")!).searchParams.get("tab"), "billing");
    return Response.json({ url: "https://billing.stripe.com/demo" });
  }
  if (url.pathname === "/v1/subscriptions/sub_demo") return Response.json(sub);
  assert.equal(url.pathname, "/rest/v1/profiles");
  if (init?.method === "PATCH") {
    assert.equal(url.searchParams.get("subscription"), "eq." + JSON.stringify(subscribed));
    subscribed = JSON.parse(String(init.body)).subscription;
    return Response.json([{ id: "owner" }]);
  }
  const filter = url.searchParams.get("subscription->>stripeSubscriptionId");
  if (filter && filter !== "eq." + subscribed.stripeSubscriptionId) return Response.json([]);
  return Response.json([{ id: "owner", email: "owner@example.invalid", subscription: subscribed }]);
};
process.env.STRIPE_SECRET_KEY = "sk_live_mock";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock";
process.env.VERCEL_ENV = "preview";
delete process.env.NEXT_PUBLIC_ENABLE_CHECKOUT;
assert.equal(await available(), false);
process.env.VERCEL_ENV = "production";
assert.equal(await available(), false);
events = [...BILLING_EVENTS];
assert.equal(await available(), true);
assert.equal(await available(new NextRequest("https://example.invalid/api/billing/checkout")), false);
assert.equal((await checkout.POST(originRequest)).status, 401);
process.env.VERCEL_ENV = "development";
process.env.STRIPE_SECRET_KEY = "sk_test_mock";
process.env.NEXT_PUBLIC_ENABLE_CHECKOUT = "true";
assert.equal((await startPlan("__proto__")).status, 400);
for (const [planId, amount, interval] of [
  ["pro_monthly", "599", "month"], ["pro_yearly", "5748", "year"],
  ["team_monthly", "1499", "month"], ["team_yearly", "14388", "year"],
]) {
  assert.equal((await startPlan(planId)).status, 200);
  assert.equal(params.get("line_items[0][price_data][unit_amount]"), amount);
  assert.equal(params.get("line_items[0][price_data][recurring][interval]"), interval);
  assert.equal(params.get("line_items[0][price_data][currency]"), "eur");
  assert.equal(params.get("metadata[app]"), "taskly");
  assert.equal(params.get("subscription_data[metadata][planId]"), planId);
  assert.ok(idempotency.startsWith("taskly-checkout-owner-" + planId + "-"));
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const deliver = async (type: string, object: object, secret = "whsec_mock") => {
  const event = { type, data: { object }, livemode: false };
  const signature = stripe.webhooks.generateTestHeaderString({ payload: JSON.stringify(event), secret });
  return (await webhook(request("billing/webhook", "POST", event, { "stripe-signature": signature }))).status;
};
const complete = "checkout.session.completed";
assert.equal(getPlan(await verifiedSubscription("owner", { planId: "team_monthly", status: "active" })).id, "starter");
assert.equal(await deliver(complete, session, "wrong"), 400);
assert.equal(await deliver(complete, { ...session, payment_status: "unpaid" }), 200);
assert.equal(await deliver(complete, { ...session, metadata: { ...metadata, app: "other" } }), 200);
assert.deepEqual(subscribed, {});
assert.equal(await deliver("checkout.session.async_payment_succeeded", session), 200);
assert.equal(getPlan(subscribed).id, "pro");
assert.equal(getPlan(await verifiedSubscription("owner", { ...subscribed, planId: "team_yearly" })).id, "pro");
assert.equal(getPlan(await verifiedSubscription("other", subscribed)).id, "starter");
assert.equal(await deliver(complete, session), 200);
assert.equal((await startPlan("team_yearly")).status, 409);
const portal = await import("../src/app/api/billing/portal/route");
const openPortal = () => portal.POST(request("billing/portal", "POST", {}));
assert.equal((await openPortal()).status, 200);
sub.metadata = { ...metadata, userId: "other" };
assert.equal((await openPortal()).status, 400);
sub.metadata = metadata;
sub.status = "past_due";
assert.equal(await deliver("customer.subscription.updated", sub), 200);
assert.equal(subscribed.status, "past_due");
sub.status = "active";
item.current_period_end += 30 * 86400;
assert.equal(await deliver("customer.subscription.updated", sub), 200);
assert.equal(subscribed.currentPeriodEnd, new Date(item.current_period_end * 1000).toISOString());
assert.equal(getPlan(subscribed).id, "pro");
sub.cancel_at_period_end = true;
sub.cancel_at = item.current_period_end;
assert.equal(await deliver("customer.subscription.updated", sub), 200);
assert.equal(subscribed.cancelAtPeriodEnd, true);
const scheduled = await verifiedSubscription("owner", subscribed);
assert.equal(getPlan(scheduled).id, "pro");
assert.equal(scheduled.cancelAt, subscribed.currentPeriodEnd);
sub.status = "canceled";
assert.equal(await deliver("customer.subscription.deleted", sub), 200);
assert.equal(await deliver(complete, session), 200);
assert.equal(getPlan(subscribed).id, "starter");
assert.equal(getPlan(await verifiedSubscription("owner", subscribed)).id, "starter");
assert.equal((await startPlan("team_yearly")).status, 200);
assert.equal(params.get("customer"), sub.customer);
console.log("OK quattro tariffe, firme, eventi differiti, portale, rinnovo, disdetta e riattivazione");

process.env.FORMSUBMIT_TOKEN = "test-endpoint-0001";
process.env.SUPPORT_EMAIL = "gabriele.forestieri0912@gmail.com";
const { POST: support } = await import("../src/app/api/support/route");
const formRequest = (data: object) => request("support", "POST", data, {"Content-Type":"application/json"});
const form = { name:" QA ", email:"qa@example.invalid", message:" Test ", _cc:"ignored@example.invalid" };
let deliveries = 0;
let stored = 0;
let acceptSupport = false;
let lastSupport: Record<string, unknown> = {};
let reply = () => Response.json({ success: "true" });
globalThis.fetch = async (input, init) => {
  if (String(input).includes("/rest/v1/support_requests?")) {
    stored++;
    lastSupport = JSON.parse(String(init?.body));
    return acceptSupport ? Response.json({id:"test-receipt"}, {status:201}) :
      Response.json({message:"private db error"}, {status:400});
  }
  deliveries++;
  assert.equal(String(input), "https://formsubmit.co/ajax/test-endpoint-0001");
  assert.equal(init?.method, "POST");
  const payload = JSON.parse(String(init?.body));
  assert.deepEqual(Object.keys(payload).sort(), ["_subject","_url","email","message","name"]);
  assert.equal(payload.message, "Test");
  assert.equal(payload.email, form.email);
  assert.equal(new URL(payload._url).pathname, "/support");
  return reply();
};
assert.equal((await support(request("support", "POST", form))).status, 415);
for (const fields of [{message:" "}, {website:"spam"}, {name:"a\nb"}, {email:"@invalid"}, {message:"x".repeat(5001)}]) {
  assert.equal((await support(formRequest({...form, ...fields}))).status, 400);
}
assert.equal(deliveries, 0);
assert.equal(stored, 0);
assert.deepEqual(await (await support(formRequest(form))).json(), { success:true });
reply = () => Response.json({success:"false", message:"Please activate your form"});
assert.equal((await support(formRequest(form))).status, 503);
reply = () => Response.json({success:"false"});
assert.equal((await support(formRequest(form))).status, 502);
reply = () => new Response("bad gateway");
assert.equal((await support(formRequest(form))).status, 502);
reply = () => new Response("sensitive provider details", {status:403});
assert.deepEqual(await (await support(formRequest(form))).json(), {error:"provider_rejected", retryInBrowser:true});
reply = () => new Response("timeout", {status:408});
assert.deepEqual(await (await support(formRequest(form))).json(), {error:"provider_rejected"});
reply = () => new Response("sensitive provider details", {status:500});
assert.deepEqual(await (await support(formRequest(form))).json(), {error:"provider_unavailable"});
reply = () => { throw new DOMException("timeout", "TimeoutError"); };
const beforeTimeout = deliveries;
const timedOut = await support(formRequest(form));
assert.equal(timedOut.status, 504);
assert.deepEqual(await timedOut.json(), {error:"provider_timeout"});
assert.equal(deliveries, beforeTimeout + 1);
reply = () => { throw new TypeError("fetch failed"); };
assert.deepEqual(await (await support(formRequest(form))).json(), {error:"provider_unreachable"});
reply = () => new Response("", {status:429});
assert.equal((await support(formRequest(form))).status, 429);
acceptSupport = true;
const beforeStorage = deliveries;
assert.equal((await support(formRequest({...form, website:"bot", saveOnly:true}))).status,400);
const savedForm = await support(formRequest({...form,saveOnly:true}));
assert.equal(savedForm.status,201);
assert.deepEqual(await savedForm.json(),{saved:true,reference:"test-receipt"});
assert.deepEqual(lastSupport,{name:"QA",email:form.email,message:"Test",reason:"browser_unconfirmed"});
assert.equal(deliveries,beforeStorage);
reply = () => { throw new DOMException("timeout", "TimeoutError"); };
assert.deepEqual(await (await support(formRequest(form))).json(), {saved:true,reference:"test-receipt"});
assert.equal(lastSupport.reason,"provider_timeout");
assert.equal(deliveries,beforeStorage + 1);
const writesAfterTimeout = stored;
reply = () => Response.json({success:true});
assert.deepEqual(await (await support(formRequest(form))).json(), {success:true});
assert.equal(stored,writesAfterTimeout);
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.RATE_LIMIT_DISABLED;
const {checkRateLimit} = await import("../src/lib/server/rateLimit");
for (let i=0; i<5; i++) assert.equal(await checkRateLimit(formRequest(form)),null);
assert.equal((await checkRateLimit(formRequest(form)))?.status,429);
assert.equal(await checkRateLimit(request("user/data","GET",undefined)),null);
console.log("OK supporto, validazione, attivazione, conferma e limite separato");

process.env.XKIRO_API_KEY = "local-test-only";
process.env.AI_DAILY_LIMIT_FREE = "1";
const {POST: planRoute} = await import("../src/app/api/ai/plan/route");
let providerStatus = 401;
let subscription: Record<string, any> = {status:"inactive"};
let changedPlan = false;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.pathname.endsWith("/chat/completions")) {
    return Response.json({choices:[{message:{content:JSON.stringify({summary:"QA",tasks:[]})}}]}, {status:providerStatus});
  }
  assert.ok(url.pathname.endsWith("/profiles"));
  assert.equal(url.searchParams.get("id"),"eq.owner");
  if (init?.method === "PATCH") {
    assert.equal(url.searchParams.get("subscription"),"eq."+JSON.stringify(subscription));
    if (!changedPlan) {
      changedPlan = true;
      subscription = {...subscription, marker:"keep"};
      return Response.json([]);
    }
    subscription = JSON.parse(String(init.body)).subscription;
    return Response.json([{id:"owner"}]);
  }
  return Response.json({subscription});
};
const ask = () => planRoute(request("ai/plan","POST",{day:"2026-12-27",mode:"extract",text:"QA"}));
assert.equal((await ask()).status,502);
assert.equal(subscription.aiQuota.count,0);
assert.equal(subscription.marker,"keep");
providerStatus = 200;
assert.equal((await ask()).status,200);
assert.equal(subscription.aiQuota.count,1);
assert.equal((await ask()).status,429);
globalThis.fetch = async (input) => {
  assert.ok(new URL(String(input)).pathname.endsWith("/profiles"));
  return Response.json({ message: "temporarily unavailable" }, { status: 400 });
};
assert.equal((await ask()).status, 503);
console.log("OK rimborso AI, limite giornaliero e blocco se il contatore non è disponibile");

const meetings = await import("../src/app/api/meetings/route");
let storedMeeting;
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input));
  assert.ok(url.pathname.endsWith("/meetings"));
  if (init?.method === "POST") {
    storedMeeting = JSON.parse(String(init.body));
    return Response.json([{...storedMeeting, id:"meeting"}]);
  }
  return Response.json(url.searchParams.get("user_id")==="eq.owner" ? [storedMeeting] : []);
};
const saved = await meetings.POST(request("meetings","POST",{title:"QA",transcript:"test",summary:"QA",user_id:"other"}));
assert.equal(saved.status,200);
assert.equal(storedMeeting.user_id,"owner");
assert.equal((await (await meetings.GET(request("meetings","GET",undefined))).json()).meetings[0].summary,"QA");
const otherToken = jwt.sign({sub:"other"},process.env.SUPABASE_JWT_SECRET,{expiresIn:"1m"});
const otherMeetings = await meetings.GET(request("meetings","GET",undefined,{Authorization:"Bearer "+otherToken}));
assert.deepEqual((await otherMeetings.json()).meetings,[]);
console.log("OK riunioni, salvataggio e lettura per proprietario");

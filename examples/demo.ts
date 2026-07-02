#!/usr/bin/env tsx
/**
 * LivenDB TypeScript Client — Interactive Demo
 *
 * Run against any LivenDB server:
 *
 *   # Default (localhost:43121, no auth)
 *   npx tsx examples/demo.ts
 *
 *   # Custom host/port with auth
 *   npx tsx examples/demo.ts --host 10.0.0.5 --port 43121 --key my-api-key
 *
 *   # Skip setup (reuse existing collection on repeat runs)
 *   npx tsx examples/demo.ts --skip-setup
 */

import { LivenClient, Pipeline, Filter, LivenRecord } from "../src/index";

// ─── Config ───────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const HOST = parseArg("--host", "127.0.0.1");
const PORT = parseInt(parseArg("--port", "43121") ?? "43121", 10);
const AUTH_KEY = parseArg("--key", undefined);
const SKIP_SETUP = args.includes("--skip-setup");
const ADDR = AUTH_KEY
  ? `${HOST}:${PORT}?auth_key=${AUTH_KEY}`
  : `${HOST}:${PORT}`;

function parseArg(
  name: string,
  fallback: string | undefined,
): string | undefined {
  const idx = args.indexOf(name);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  for (const arg of args) {
    if (arg.startsWith(`${name}=`)) return arg.slice(name.length + 1);
  }
  return fallback;
}

// ─── DataValue helpers ────────────────────────────────────────────────

/**
 * Extract a field from a record's value.
 *
 * The server stores JSON values as `DataValue::String` containing the
 * serialized JSON payload.  This helper parses those strings and
 * navigates into the resulting object.
 */
function field(record: LivenRecord, name: string): unknown {
  let obj: Record<string, unknown> | undefined;

  if (record.value.type === "Object") {
    const dv = record.value.value[name];
    if (!dv) return undefined;
    switch (dv.type) {
      case "String":
        return dv.value;
      case "Int":
        return dv.value;
      case "Float":
        return dv.value;
      case "Bool":
        return dv.value;
      default:
        return dv;
    }
  }

  if (record.value.type === "String") {
    try {
      obj = JSON.parse(record.value.value);
    } catch {
      return record.value.value;
    }
    return obj?.[name];
  }

  if (record.value.type === "Int") return record.value.value;
  if (record.value.type === "Float") return record.value.value;
  if (record.value.type === "Bool") return record.value.value;

  return undefined;
}

/** Pretty-print a value for display. */
function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function hr(title: string) {
  console.log(`\n${"─".repeat(58)}`);
  console.log(`  ${title}`);
  console.log(`${"─".repeat(58)}`);
}

function section(title: string) {
  console.log(`\n  ▸ ${title}`);
}

function result(label: string, data: unknown) {
  const json = JSON.stringify(data, null, 2);
  console.log(`    ${label}:`, json.replace(/\n/g, "\n    "));
}

// ─── Main ─────────────────────────────────────────────────────────────

async function main() {
  console.log(`
╔══════════════════════════════════════════════════════╗
║           LivenDB TypeScript Client Demo             ║
╚══════════════════════════════════════════════════════╝`);

  console.log(
    `\n  Target server: ${HOST}:${PORT}${AUTH_KEY ? " (authenticated)" : ""}\n`,
  );

  let client: LivenClient;

  try {
    client = await LivenClient.connect(ADDR);
    console.log("  ✅ Connected to LivenDB\n");
  } catch (err) {
    console.error(`  ❌ Connection failed: ${err}`);
    console.log(
      `\n  Make sure LivenDB is running:\n    docker run -p ${PORT}:${PORT} ghcr.io/livendb/liven\n`,
    );
    process.exit(1);
  }

  const COLLECTION = "demo_users";

  // ─── 1. CRUD Operations ─────────────────────────────────────────────

  hr("1. CRUD Operations");

  if (!SKIP_SETUP) {
    await client.dropStream(COLLECTION).catch(() => {});

    section("Insert records");
    await client.insert(COLLECTION, "alice", {
      name: "Alice",
      email: "alice@example.com",
      role: "admin",
      age: 32,
    });
    await client.insert(COLLECTION, "bob", {
      name: "Bob",
      email: "bob@example.com",
      role: "editor",
      age: 28,
    });
    await client.insert(COLLECTION, "carol", {
      name: "Carol",
      email: "carol@example.com",
      role: "viewer",
      age: 45,
    });
    await client.insert(COLLECTION, "dave", {
      name: "Dave",
      email: "dave@example.com",
      role: "editor",
      age: 23,
    });
    await client.insert(COLLECTION, "eve", {
      name: "Eve",
      email: "eve@example.com",
      role: "admin",
      age: 38,
    });
    result("Inserted 5 users", "✅ done");
  }

  section("Get single record by key");
  const user = await client.get(COLLECTION, "alice");
  console.log(`    name:  ${show(field(user[0], "name"))}`);
  console.log(`    email: ${show(field(user[0], "email"))}`);
  console.log(`    role:  ${show(field(user[0], "role"))}`);

  section("Upsert (insert or replace)");
  await client.upsert(COLLECTION, "alice", {
    name: "Alice Smith",
    email: "alice@newdomain.com",
    role: "admin",
    age: 33,
  });
  const updated = await client.get(COLLECTION, "alice");
  console.log(`    name:  ${show(field(updated[0], "name"))}`);
  console.log(`    email: ${show(field(updated[0], "email"))}`);

  section("Update (merge)");
  await client.update(COLLECTION, "bob", { age: 29 });
  const merged = await client.get(COLLECTION, "bob");
  console.log(`    name: ${show(field(merged[0], "name"))}`);
  console.log(`    age:  ${show(field(merged[0], "age"))}`);

  // ─── 2. Batch Operations ────────────────────────────────────────────

  hr("2. Batch Operations");

  if (!SKIP_SETUP) {
    await client.dropStream("demo_orders").catch(() => {});

    section("Batch insert orders");
    await client.insertMany("demo_orders", [
      ["o1", { user: "alice", amount: 150, status: "completed", items: 3 }],
      ["o2", { user: "bob", amount: 45, status: "pending", items: 1 }],
      ["o3", { user: "carol", amount: 320, status: "completed", items: 5 }],
      ["o4", { user: "alice", amount: 75, status: "refunded", items: 2 }],
      ["o5", { user: "dave", amount: 210, status: "completed", items: 4 }],
      ["o6", { user: "eve", amount: 99, status: "pending", items: 1 }],
      ["o7", { user: "bob", amount: 500, status: "completed", items: 7 }],
      ["o8", { user: "carol", amount: 25, status: "cancelled", items: 1 }],
    ]);
    result("Inserted 8 orders", "✅ done");
  }

  section("Batch upsert");
  await client.upsertMany("demo_orders", [
    ["o2", { user: "bob", amount: 45, status: "completed", items: 1 }],
    ["o9", { user: "frank", amount: 200, status: "pending", items: 3 }],
  ]);
  result("Updated o2, inserted o9", "✅ done");

  // ─── 3. Pipeline Queries ────────────────────────────────────────────

  hr("3. Pipeline Queries");

  section("Filter: completed orders over $100");
  const bigOrders = await client.run(
    Pipeline.from("demo_orders")
      .filter(Filter.field("status").eq("completed"))
      .filter(Filter.field("amount").gte(100)),
  );
  const orderLines = bigOrders.map(
    (r) => `${r.key}: $${field(r, "amount")} (${field(r, "user")})`,
  );
  result(`Found ${bigOrders.length} orders`, orderLines);

  section("Sort: top 3 highest-value orders");
  const topOrders = await client.run(
    Pipeline.from("demo_orders").sort("amount", true).limit(3),
  );
  result(
    "Top 3",
    topOrders.map((r) => `${r.key}: $${field(r, "amount")}`),
  );

  section("Count all orders");
  const countAll = await client.count("demo_orders");
  result("Total orders", countAll);

  section("Paginate: page 1, 3 per page");
  const page1 = await client.page("demo_orders", 1, 3);
  result(
    "Page 1",
    page1.map((r) => r.key),
  );

  const page2 = await client.page("demo_orders", 2, 3);
  result(
    "Page 2",
    page2.map((r) => r.key),
  );

  section("Field projection: only user and amount");
  const projected = await client.run(
    Pipeline.from("demo_orders").map(["user", "amount"]),
  );
  result("Projected fields", projected);

  section("Group by status with count");
  const grouped = await client.run(
    Pipeline.from("demo_orders").group("status", ["count", "sum(amount)"]),
  );
  result("Grouped", grouped);

  section("Distinct users who placed orders");
  const distinct = await client.distinct("demo_orders", "user");
  result("Unique users", distinct);

  // ─── 4. Joins ───────────────────────────────────────────────────────

  hr("4. Joins (Enrich)");

  section("Enrich orders with user details (via Pipeline builder)");
  const enriched = await client.run(
    Pipeline.from("demo_orders").enrich(COLLECTION, "user").limit(3),
  );
  result(
    "Enriched orders",
    enriched.map((r) => ({
      order: r.key,
      amount: field(r, "amount"),
      user_name: field(r, "name"),
      user_email: field(r, "email"),
    })),
  );

  // ─── 5. Time-Windowed Aggregation ───────────────────────────────────

  hr("5. Time-Windowed Aggregation");

  section("Count orders in 1-minute windows");
  const windowed = await client.run(
    Pipeline.from("demo_orders").window(60000, "count"),
  );
  if (windowed.length > 0) {
    result("Window results", windowed);
  } else {
    console.log(
      "    (server timestamps may not have enough spread for windowing)",
    );
  }

  // ─── 6. Live Subscription ───────────────────────────────────────────

  hr("6. Live Subscription");

  section("Listen for new high-value orders");
  const listenDsl = Pipeline.from("demo_orders")
    .filter(Filter.field("amount").gte(200))
    .buildListen();
  result("Listen DSL", listenDsl);
  console.log(
    "    (run this in another terminal to subscribe to real-time updates)",
  );

  // ─── 7. Pipeline Mutations ──────────────────────────────────────────

  hr("7. Pipeline Mutations");

  section("Bulk update: mark all completed orders as 'fulfilled'");
  await client.runUpdate(
    Pipeline.from("demo_orders").filter(Filter.field("status").eq("completed")),
    { status: "fulfilled", fulfilled_at: new Date().toISOString() },
  );
  const fulfilled = await client.run(
    Pipeline.from("demo_orders").filter(Filter.field("status").eq("fulfilled")),
  );
  result(
    `Updated ${fulfilled.length} orders`,
    fulfilled.map((r) => r.key),
  );

  section("Bulk delete: remove cancelled orders");
  await client.runDelete(
    Pipeline.from("demo_orders").filter(Filter.field("status").eq("cancelled")),
  );
  const remaining = await client.count("demo_orders");
  result("Remaining orders after delete", remaining);

  // ─── 8. Vector Search ───────────────────────────────────────────────

  hr("8. Vector Similarity Search");

  if (!SKIP_SETUP) {
    await client.dropStream("demo_vectors").catch(() => {});

    section("Insert vector embeddings");
    await client.insertMany("demo_vectors", [
      ["doc1", { title: "Machine Learning", embedding: [1, 0, 0, 0, 1] }],
      ["doc2", { title: "Deep Learning", embedding: [1, 1, 0, 0, 0] }],
      ["doc3", { title: "Database Systems", embedding: [0, 0, 1, 1, 0] }],
      ["doc4", { title: "Vector Search", embedding: [0, 0, 0, 1, 1] }],
      ["doc5", { title: "Web Development", embedding: [0, 1, 1, 0, 0] }],
    ]);
    result("Inserted 5 documents with embeddings", "✅ done");
  }

  section("Search: documents similar to [1, 0, 0, 0, 1]");
  const vecResults = await client.vectorFilter(
    "demo_vectors",
    "embedding",
    [1, 0, 0, 0, 1],
    0.5,
  );
  result(
    "Matches",
    vecResults.map((r) => `${r.key}: ${field(r, "title")}`),
  );

  // ─── 9. Metadata ────────────────────────────────────────────────────

  hr("9. Server Metadata");

  section("List streams");
  const streams = await client.streams();
  result(
    "Active streams",
    streams.map((r) => r.stream_name),
  );

  section("Server status");
  const status = await client.status();
  result("Status", status);

  // ─── 10. Raw DSL ────────────────────────────────────────────────────

  hr("10. Raw DSL");

  section("Execute arbitrary LIVEN DSL string");
  const rawResult = await client.query(`from("${COLLECTION}") | count()`);
  result("Raw DSL count", rawResult);

  // ─── Cleanup ────────────────────────────────────────────────────────

  if (!SKIP_SETUP) {
    hr("Cleanup");

    section("Drop demo streams");
    await client.dropStream(COLLECTION);
    await client.dropStream("demo_orders");
    await client.dropStream("demo_vectors");
    result("Demo streams dropped", "✅ done");
  }

  client.close();
  console.log(`\n  ✅ Demo complete — connection closed.\n`);
}

main().catch((err) => {
  console.error(`\n  ❌ Demo failed: ${err.message}\n`);
  process.exit(1);
});

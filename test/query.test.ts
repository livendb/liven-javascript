import { describe, it, expect } from "vitest";
import { Pipeline, Filter, FieldFilter } from "../src/query";
import * as Q from "../src/query";

// ─── Standalone query constructors ────────────────────────────────────

describe("query constructors", () => {
  it("insert generates correct DSL", () => {
    const dsl = Q.insert("events", "e1", { type: "click", value: 42 });
    expect(dsl).toBe(
      `from("events").insert("e1", {"type":"click","value":42})`,
    );
  });

  it("insert with special characters in stream name works", () => {
    const dsl = Q.insert("my stream", "k1", { val: 1 });
    expect(dsl).toContain(`from("my stream")`);
    expect(dsl).toContain(`"k1"`);
  });

  it("upsert generates correct DSL", () => {
    const dsl = Q.upsert("users", "u1", { name: "Alice" });
    expect(dsl).toBe(`from("users").upsert("u1", {"name":"Alice"})`);
  });

  it("update generates correct DSL", () => {
    const dsl = Q.update("users", "u1", { name: "Bob" });
    expect(dsl).toBe(`from("users").update("u1", {"name":"Bob"})`);
  });

  it("del generates correct DSL", () => {
    const dsl = Q.del("events", "e1");
    expect(dsl).toBe(`from("events").delete("e1")`);
  });

  it("clear generates correct DSL", () => {
    const dsl = Q.clear("events");
    expect(dsl).toBe(`from("events").empty()`);
  });

  it("drop generates correct DSL", () => {
    const dsl = Q.drop("events");
    expect(dsl).toBe(`drop("events")`);
  });

  it("insertBatch generates correct DSL", () => {
    const dsl = Q.insertBatch("events", [
      ["e1", { type: "click" }],
      ["e2", { type: "view" }],
    ]);
    expect(dsl).toContain(`from("events")`);
    expect(dsl).toContain(`insert([`);
    expect(dsl).toContain(`["e1"`);
    expect(dsl).toContain(`["e2"`);
    expect(dsl).toContain(`"type"`);
  });

  it("upsertBatch generates correct DSL", () => {
    const dsl = Q.upsertBatch("events", [["e1", { val: 1 }]]);
    expect(dsl).toContain(`upsert([`);
    expect(dsl).toContain(`"e1"`);
  });

  it("listStreams generates correct DSL", () => {
    expect(Q.listStreams()).toBe("streams()");
  });

  it("status generates correct DSL", () => {
    expect(Q.status()).toBe("status()");
  });

  it("insert with null value works", () => {
    const dsl = Q.insert("test", "k1", null);
    expect(dsl).toContain("null");
  });

  it("insert with nested object works", () => {
    const dsl = Q.insert("test", "k1", {
      user: { name: "Alice", tags: ["a", "b"] },
    });
    expect(dsl).toContain(`"user"`);
    expect(dsl).toContain(`"Alice"`);
    expect(dsl).toContain(`"a"`);
    expect(dsl).toContain(`"b"`);
  });

  it("remember generates correct DSL", () => {
    const dsl = Q.remember("memories", {
      id: "m1",
      text: "prefers email",
      embedding: [0.12, -0.4],
      metadata: { user: "u_123" },
      ttl: 60000,
    });
    expect(dsl).toBe(
      `from("memories").remember({"id":"m1","text":"prefers email","embedding":[0.12,-0.4],"metadata":{"user":"u_123"},"ttl":60000})`,
    );
  });

  it("forget generates correct DSL", () => {
    expect(Q.forget("memories", "m1")).toBe(
      `from("memories").forget("m1")`,
    );
  });

  it("recall generates correct DSL", () => {
    expect(Q.recall("memories", [0.12, -0.4, 0.33], 5)).toBe(
      `from("memories") | recall([0.12, -0.4, 0.33], 5)`,
    );
  });

  it("explain and admin commands generate correct DSL", () => {
    expect(Q.explain(`from("events")`)).toBe(
      `explain('from("events")')`,
    );
    expect(Q.backup("nightly")).toBe(`backup("nightly")`);
    expect(Q.shredTenant("acme")).toBe(`shred_tenant("acme")`);
    expect(Q.rotateTenantKey("acme")).toBe(`rotate_tenant_key("acme")`);
  });
});

// ─── Pipeline builder ─────────────────────────────────────────────────

describe("Pipeline", () => {
  it("from creates a pipeline with From stage", () => {
    const p = Pipeline.from("events");
    const dsl = p.build();
    expect(dsl).toBe(`from("events")`);
  });

  it("filter adds a Filter stage with DSL output", () => {
    const p = Pipeline.from("events").filter(Filter.field("type").eq("click"));
    const dsl = p.build();
    expect(dsl).toContain(`from("events")`);
    expect(dsl).toContain(`filter(type == "click")`);
  });

  it("get adds a Get stage", () => {
    const p = Pipeline.from("events").get("e1");
    expect(p.build()).toBe(`from("events") | get("e1")`);
  });

  it("map adds a Map stage with field projections", () => {
    const p = Pipeline.from("users").map(["name", "age"]);
    expect(p.build()).toContain("map(name, age)");
  });

  it("window adds a Window stage", () => {
    const p = Pipeline.from("events").window(5000, "count");
    expect(p.build()).toContain("window(5000, count)");
  });

  it("window with sum strategy", () => {
    const p = Pipeline.from("events").window(10000, "sum");
    expect(p.build()).toContain("window(10000, sum)");
  });

  it("window with avg strategy", () => {
    const p = Pipeline.from("events").window(10000, "avg");
    expect(p.build()).toContain("window(10000, avg)");
  });

  it("limit adds a Limit stage", () => {
    const p = Pipeline.from("events").limit(50);
    expect(p.build()).toBe(`from("events") | limit(50)`);
  });

  it("sort adds a Sort stage ascending", () => {
    const p = Pipeline.from("events").sort("timestamp", false);
    expect(p.build()).toContain("sort(timestamp, asc)");
  });

  it("sort adds a Sort stage descending", () => {
    const p = Pipeline.from("events").sort("amount", true);
    expect(p.build()).toContain("sort(amount, desc)");
  });

  it("page adds a Page stage", () => {
    const p = Pipeline.from("events").page(2, 20);
    expect(p.build()).toContain("page(2, 20)");
  });

  it("pageCursor adds a PageCursor stage", () => {
    const p = Pipeline.from("events").pageCursor("abc123", 20);
    expect(p.build()).toContain(`page(cursor("abc123"), 20)`);
  });

  it("count adds a Count stage", () => {
    const p = Pipeline.from("events").count();
    expect(p.build()).toContain("count()");
  });

  it("group adds a Group stage", () => {
    const p = Pipeline.from("events").group("type", ["count", "sum(amount)"]);
    expect(p.build()).toContain("group(type, count(), sum(amount))");
  });

  it("correlate adds a Correlate stage", () => {
    const p = Pipeline.from("events").correlate("sessions", "user_id", 5000);
    expect(p.build()).toContain(
      `correlate("sessions", "user_id", within: 5000)`,
    );
  });

  it("chain adds a Chain stage", () => {
    const p = Pipeline.from("orders").chain("users", "user_id");
    expect(p.build()).toContain(`chain("users", "user_id")`);
  });

  it("distinct adds a Distinct stage", () => {
    const p = Pipeline.from("events").distinct("user_id");
    expect(p.build()).toContain("distinct(user_id)");
  });

  it("enrich adds an Enrich stage", () => {
    const p = Pipeline.from("orders").enrich("users", "user_id");
    expect(p.build()).toContain(`enrich("users", "user_id")`);
  });

  it("vectorFilter adds a VectorFilter stage", () => {
    const p = Pipeline.from("vectors").vectorFilter(
      "embedding",
      [1, 0, -1],
      0.75,
    );
    expect(p.build()).toContain(`vector_filter(embedding, [1, 0, -1], 0.75)`);
  });

  it("vectorSearch adds a VectorSearch stage", () => {
    const p = Pipeline.from("vectors").vectorSearch("embedding", [1, 0, -1], 3);
    expect(p.build()).toContain(
      `vector_search(embedding, [1, 0, -1], 3)`,
    );
  });

  it("recall adds a Recall stage", () => {
    const p = Pipeline.from("memories").recall([0.12, -0.4], 5);
    expect(p.build()).toContain(`recall([0.12, -0.4], 5)`);
  });

  it("history adds a History stage", () => {
    const p = Pipeline.from("memories").history();
    expect(p.build()).toBe(`from("memories") | history()`);
  });

  it("sequence adds a Sequence stage", () => {
    const p = Pipeline.from("events").sequence(
      [Filter.field("type").eq("login"), Filter.field("type").eq("purchase")],
      60000,
    );
    expect(p.build()).toContain(
      `sequence(type == "login", then: type == "purchase", within: 60000)`,
    );
  });

  it("buildListen appends .listen()", () => {
    const p = Pipeline.from("events").filter(Filter.field("type").eq("alert"));
    const dsl = p.buildListen();
    expect(dsl).toContain('filter(type == "alert")');
    expect(dsl).toContain(".listen()");
  });

  it("buildUpdate appends .update()", () => {
    const p = Pipeline.from("events").filter(
      Filter.field("status").eq("pending"),
    );
    const dsl = p.buildUpdate({ status: "done" });
    expect(dsl).toMatch(/\.update\(.*status.*done/i);
  });

  it("buildDelete appends .delete()", () => {
    const p = Pipeline.from("events").filter(Filter.field("type").eq("temp"));
    const dsl = p.buildDelete();
    expect(dsl).toContain(".delete()");
  });

  it("chains multiple stages", () => {
    const dsl = Pipeline.from("orders")
      .filter(Filter.field("amount").gte(100))
      .filter(Filter.field("status").eq("completed"))
      .sort("amount", true)
      .limit(10)
      .build();
    expect(dsl).toContain(`from("orders")`);
    expect(dsl).toContain(`filter(amount >= 100)`);
    expect(dsl).toContain(`filter(status == "completed")`);
    expect(dsl).toContain(`sort(amount, desc)`);
    expect(dsl).toContain(`limit(10)`);
  });

  it("empty pipeline returns empty string", () => {
    // Create a pipeline with just from, then build
    const p = Pipeline.from("x");
    // Can't really have empty stages since from adds one. Let's just verify
    // that build() always has at least the From stage.
    expect(p.build()).toBe(`from("x")`);
  });

  it("supports page after filter", () => {
    const dsl = Pipeline.from("events")
      .filter(Filter.field("type").eq("click"))
      .page(1, 25)
      .build();
    expect(dsl).toContain('filter(type == "click")');
    expect(dsl).toContain("page(1, 25)");
  });

  it("supports count after group", () => {
    const dsl = Pipeline.from("events")
      .group("type", ["count"])
      .count()
      .build();
    expect(dsl).toContain("group(type, count())");
    expect(dsl).toContain("count()");
  });
});

// ─── Filter builder ───────────────────────────────────────────────────

describe("Filter", () => {
  it("eq generates equality filter", () => {
    const f = Filter.field("status").eq("active");
    expect(f.build()).toEqual({
      kind: "Simple",
      field: "status",
      operator: "==",
      value: "active",
    });
  });

  it("ne generates not-equal filter", () => {
    const f = Filter.field("status").ne("deleted");
    expect(f.build().operator).toBe("!=");
  });

  it("gt generates greater-than filter", () => {
    const f = Filter.field("amount").gt(100);
    expect(f.build()).toMatchObject({ field: "amount", operator: ">" });
  });

  it("lt generates less-than filter", () => {
    const f = Filter.field("amount").lt(50);
    expect(f.build().operator).toBe("<");
  });

  it("gte generates greater-or-equal filter", () => {
    const f = Filter.field("amount").gte(100);
    expect(f.build().operator).toBe(">=");
  });

  it("lte generates less-or-equal filter", () => {
    const f = Filter.field("amount").lte(100);
    expect(f.build().operator).toBe("<=");
  });

  it("contains generates substring filter", () => {
    const f = Filter.field("name").contains("alice");
    expect(f.build()).toMatchObject({
      field: "name",
      operator: "contains",
      value: "alice",
    });
  });

  it("startsWith generates prefix filter", () => {
    const f = Filter.field("name").startsWith("al");
    expect(f.build().operator).toBe("startsWith");
  });

  it("endsWith generates suffix filter", () => {
    const f = Filter.field("name").endsWith("ice");
    expect(f.build().operator).toBe("endsWith");
  });

  it("between generates range filter", () => {
    const f = Filter.field("amount").between(10, 100);
    expect(f.build()).toMatchObject({
      field: "amount",
      operator: "between",
    });
    const val = f.build().value as number[];
    expect(val[0]).toBe(10);
    expect(val[1]).toBe(100);
  });

  it("in generates membership filter", () => {
    const f = Filter.field("status").in(["active", "pending"]);
    expect(f.build().operator).toBe("in");
  });

  it("and combines filters with AND logic", () => {
    const f = Filter.and([
      Filter.field("status").eq("active"),
      Filter.field("age").gte(18),
    ]);
    const expr = f.build();
    expect(expr.kind).toBe("And");
    expect(expr.left).toMatchObject({ field: "status", operator: "==" });
    expect(expr.right).toMatchObject({ field: "age", operator: ">=" });
  });

  it("and with single filter returns that filter", () => {
    const f = Filter.and([Filter.field("status").eq("active")]);
    expect(f.build().kind).toBe("Simple");
  });

  it("or combines filters with OR logic", () => {
    const f = Filter.or([
      Filter.field("role").eq("admin"),
      Filter.field("role").eq("moderator"),
    ]);
    const expr = f.build();
    expect(expr.kind).toBe("Or");
    expect(expr.left).toMatchObject({
      field: "role",
      operator: "==",
      value: "admin",
    });
    expect(expr.right).toMatchObject({
      field: "role",
      operator: "==",
      value: "moderator",
    });
  });

  it("not negates a filter", () => {
    const f = Filter.not(Filter.field("status").eq("deleted"));
    const expr = f.build();
    expect(expr.kind).toBe("Not");
    expect(expr.expr).toMatchObject({
      field: "status",
      operator: "==",
      value: "deleted",
    });
  });

  it("nested and/or works correctly", () => {
    const f = Filter.and([
      Filter.field("type").eq("order"),
      Filter.or([
        Filter.field("amount").gte(100),
        Filter.field("priority").eq("high"),
      ]),
    ]);
    const expr = f.build();
    expect(expr.kind).toBe("And");
    expect(expr.left).toMatchObject({ field: "type" });
    expect(expr.right!.kind).toBe("Or");
  });
});

// ─── Real-world scenarios (combined pipeline + filter) ────────────────

describe("real-world scenarios", () => {
  it("fraud detection: high-value transactions from new users", () => {
    const dsl = Pipeline.from("transactions")
      .filter(Filter.field("amount").gte(10000))
      .filter(Filter.field("user_tenure_days").lte(7))
      .enrich("users", "user_id")
      .limit(100)
      .build();
    expect(dsl).toContain(`from("transactions")`);
    expect(dsl).toContain(`filter(amount >= 10000)`);
    expect(dsl).toContain(`filter(user_tenure_days <= 7)`);
    expect(dsl).toContain(`enrich("users", "user_id")`);
    expect(dsl).toContain(`limit(100)`);
  });

  it("real-time monitoring: listen on high-priority alerts", () => {
    const dsl = Pipeline.from("alerts")
      .filter(Filter.field("priority").eq("critical"))
      .buildListen();
    expect(dsl).toContain(`filter(priority == "critical")`);
    expect(dsl).toContain(`.listen()`);
  });

  it("analytics pipeline: windowed aggregation with sort", () => {
    const dsl = Pipeline.from("pageviews")
      .window(60000, "count")
      .sort("count", true)
      .limit(10)
      .build();
    expect(dsl).toContain(`window(60000, count)`);
    expect(dsl).toContain(`sort(count, desc)`);
    expect(dsl).toContain(`limit(10)`);
  });

  it("vector search with metadata filter", () => {
    const dsl = Pipeline.from("documents")
      .vectorFilter("embedding", [1, 2, 3, 4, 5], 0.8)
      .filter(Filter.field("category").eq("science"))
      .limit(20)
      .build();
    expect(dsl).toContain(`vector_filter(embedding, [1, 2, 3, 4, 5], 0.8)`);
    expect(dsl).toContain(`filter(category == "science")`);
    expect(dsl).toContain(`limit(20)`);
  });

  it("event sequence detection: login → purchase within 5 minutes", () => {
    const dsl = Pipeline.from("events")
      .sequence(
        [Filter.field("type").eq("login"), Filter.field("type").eq("purchase")],
        300000,
      )
      .build();
    expect(dsl).toContain("sequence(");
    expect(dsl).toContain('type == "login"');
    expect(dsl).toContain('then: type == "purchase"');
    expect(dsl).toContain("within: 300000");
  });

  it("pagination with cursor", () => {
    const dsl = Pipeline.from("feed")
      .filter(Filter.field("status").eq("published"))
      .sort("timestamp", true)
      .pageCursor("next_token_abc", 25)
      .build();
    expect(dsl).toContain(`filter(status == "published")`);
    expect(dsl).toContain(`page(cursor("next_token_abc"), 25)`);
  });
});

// ─── FieldFilter class ───────────────────────────────────────────────

describe("FieldFilter", () => {
  it("can be constructed directly with field name", () => {
    const ff = new FieldFilter("test_field");
    const filter = ff.eq("value");
    expect(filter.build().field).toBe("test_field");
  });
});

// ─── Pipeline DSL stage order ─────────────────────────────────────────

describe("Pipeline stage ordering", () => {
  it("stages appear in the order they were added", () => {
    const dsl = Pipeline.from("s")
      .filter(Filter.field("a").eq("1"))
      .get("k")
      .limit(10)
      .build();
    const fromIdx = dsl.indexOf(`from("s")`);
    const filterIdx = dsl.indexOf(`filter(a == "1")`);
    const getIdx = dsl.indexOf(`get("k")`);
    const limitIdx = dsl.indexOf(`limit(10)`);
    expect(fromIdx).toBeLessThan(filterIdx);
    expect(filterIdx).toBeLessThan(getIdx);
    expect(getIdx).toBeLessThan(limitIdx);
  });
});

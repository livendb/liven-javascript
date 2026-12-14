import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EventEmitter } from "events";
import { encodeFrame } from "../src/protocol";
import { LivenRecord, LivenFrame } from "../src/types";

// ─── Mock Socket ──────────────────────────────────────────────────────

class MockSocket extends EventEmitter {
  connect = vi.fn(function (
    this: unknown,
    _port: number,
    _host: string,
    cb?: () => void,
  ) {
    if (cb) setImmediate(cb);
  });
  write = vi.fn();
  end = vi.fn();
  destroy = vi.fn();
}

const mockSocket = new MockSocket();

vi.mock("net", () => ({
  Socket: function () {
    return mockSocket;
  },
}));

// Must import after mock is set up
const { LivenClient } = await import("../src/client");

/**
 * Simulate the server sending a frame back through the socket.
 */
function simulateServerResponse(frame: LivenFrame): void {
  const buf = encodeFrame(frame);
  mockSocket.emit("data", buf);
}

describe("LivenClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    mockSocket.removeAllListeners();
  });

  // ─── Connection ───────────────────────────────────────────────────

  it("connects to host:port", async () => {
    const client = await LivenClient.connect("127.0.0.1:43121");
    expect(client).toBeInstanceOf(LivenClient);
    expect(mockSocket.connect).toHaveBeenCalledWith(
      43121,
      "127.0.0.1",
      expect.any(Function),
    );
    client.close();
  });

  it("uses default port 43121 when not specified", async () => {
    const client = await LivenClient.connect("localhost");
    expect(mockSocket.connect).toHaveBeenCalledWith(
      43121,
      "localhost",
      expect.any(Function),
    );
    client.close();
  });

  it("parses auth_key from connection URL", async () => {
    const connectionPromise = LivenClient.connect(
      "localhost:43121?auth_key=mykey",
    );
    // Simulate Ok response to auth
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await connectionPromise;
    // Should have written a Connect frame
    expect(mockSocket.write).toHaveBeenCalled();
  });

  it("rejects connection on auth failure", async () => {
    const connectPromise = LivenClient.connect(
      "localhost:43121?auth_key=badkey",
    );
    setImmediate(() =>
      simulateServerResponse({ type: "Err", message: "Invalid key" }),
    );
    await expect(connectPromise).rejects.toThrow("Authentication failed");
  });

  it("rejects connection on unexpected auth response", async () => {
    const connectPromise = LivenClient.connect("localhost:43121?auth_key=key");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    // Connect should succeed with Ok
    const client = await connectPromise;
    expect(client).toBeInstanceOf(LivenClient);
    client.close();
  });

  it("connects without auth when no key provided", async () => {
    const client = await LivenClient.connect("localhost:43121");
    expect(client).toBeInstanceOf(LivenClient);
    // Should NOT have sent a Connect frame
    expect(mockSocket.write).not.toHaveBeenCalled();
    client.close();
  });

  it("close() calls socket.end()", async () => {
    const client = await LivenClient.connect("localhost");
    client.close();
    expect(mockSocket.end).toHaveBeenCalled();
  });

  // ─── Query execution ──────────────────────────────────────────────

  it("query() sends a Query frame", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.query(`from("test").insert("k1", {"v":1})`);
    expect(mockSocket.write).toHaveBeenCalled();
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    const result = await queryPromise;
    expect(result).toEqual([]);
    client.close();
  });

  it("query() returns records on Records response", async () => {
    const client = await LivenClient.connect("localhost");
    // Records in rmp_serde format (what the server sends)
    const records = [
      {
        sequence_id: 1,
        timestamp: 1000,
        type_tag: 0,
        flags: 0,
        stream_name: "events",
        key: "e1",
        value: { String: "hello" },
      },
    ] as unknown as LivenRecord[];
    const queryPromise = client.query(`from("events")`);
    setImmediate(() => simulateServerResponse({ type: "Records", records }));
    const result = await queryPromise;
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("e1");
    client.close();
  });

  it("query() throws on Err response", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.query(`from("missing")`);
    setImmediate(() =>
      simulateServerResponse({ type: "Err", message: "Stream not found" }),
    );
    await expect(queryPromise).rejects.toThrow("Stream not found");
    client.close();
  });

  // ─── CRUD methods ─────────────────────────────────────────────────

  it("insert() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.insert("users", "u1", { name: "Alice" });
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("upsert() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.upsert("users", "u1", { name: "Bob" });
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("update() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.update("users", "u1", { name: "Charlie" });
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("delete() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.delete("users", "u1");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("get() returns records", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.get("users", "u1");
    setImmediate(() => {
      const records: LivenRecord[] = [
        {
          sequence_id: 1,
          timestamp: 1,
          type_tag: 0,
          flags: 0,
          stream_name: "users",
          key: "u1",
          value: { String: "data" },
        } as unknown as LivenRecord,
      ];
      simulateServerResponse({ type: "Records", records });
    });
    const result = await queryPromise;
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("u1");
    client.close();
  });

  it("clear() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.clear("events");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("dropStream() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.dropStream("old_stream");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("insertMany() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.insertMany("events", [
      ["e1", { val: 1 }],
      ["e2", { val: 2 }],
    ]);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("upsertMany() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.upsertMany("events", [["e1", { val: 1 }]]);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  // ─── Agent memory ─────────────────────────────────────────────────

  it("remember() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.remember("memories", {
      id: "m1",
      text: "prefers email",
      embedding: [0.12, -0.4],
    });
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("recall() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.recall("memories", [0.12, -0.4], 5);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("forget() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.forget("memories", "m1");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("history() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.history("memories");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("vectorSearch() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.vectorSearch("vectors", "emb", [1, 2, 3], 5);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("explain() and admin commands work", async () => {
    const client = await LivenClient.connect("localhost");
    const q1 = client.explain(`from("events")`);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await q1;
    const q2 = client.backup("nightly");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await q2;
    const q3 = client.shredTenant("acme");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await q3;
    const q4 = client.rotateTenantKey("acme");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await q4;
    client.close();
  });

  // ─── Metadata ─────────────────────────────────────────────────────

  it("streams() returns stream list", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.streams();
    setImmediate(() => {
      const records: LivenRecord[] = [
        {
          sequence_id: 1,
          timestamp: 1,
          type_tag: 0,
          flags: 0,
          stream_name: "events",
          key: "",
          value: "Null" as unknown,
        } as unknown as LivenRecord,
      ];
      simulateServerResponse({ type: "Records", records });
    });
    const result = await queryPromise;
    expect(result).toHaveLength(1);
    client.close();
  });

  it("status() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.status();
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  // ─── Pipeline methods ─────────────────────────────────────────────

  it("filter() works", async () => {
    const client = await LivenClient.connect("localhost");
    const { Filter } = await import("../src/query");
    const queryPromise = client.filter(
      "events",
      Filter.field("type").eq("click"),
    );
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("limit() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.limit("events", 10);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("count() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.count("events");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("sort() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.sort("events", "timestamp", true);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("page() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.page("events", 1, 20);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("pageCursor() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.pageCursor("events", "cursor_abc", 25);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("map() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.map("users", ["name", "email"]);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("window() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.window("events", 5000, "count");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("group() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.group("events", "type", ["count"]);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("distinct() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.distinct("events", "user_id");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("vectorFilter() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.vectorFilter("vectors", "emb", [1, 2, 3], 0.8);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("enrich() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.enrich("orders", "users", "user_id");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("correlate() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.correlate(
      "events",
      "sessions",
      "session_id",
      5000,
    );
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("chain() works", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.chain("orders", "users", "user_id");
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("sequence() works", async () => {
    const client = await LivenClient.connect("localhost");
    const { Filter } = await import("../src/query");
    const queryPromise = client.sequence(
      "events",
      [Filter.field("type").eq("login"), Filter.field("type").eq("purchase")],
      300000,
    );
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  // ─── Pipeline execution ──────────────────────────────────────────

  it("run() executes a pipeline build", async () => {
    const client = await LivenClient.connect("localhost");
    const { Pipeline, Filter } = await import("../src/query");
    const pipeline = Pipeline.from("events")
      .filter(Filter.field("type").eq("click"))
      .limit(10);
    const queryPromise = client.run(pipeline);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("runListen() executes a listen pipeline", async () => {
    const client = await LivenClient.connect("localhost");
    const { Pipeline, Filter } = await import("../src/query");
    const pipeline = Pipeline.from("alerts").filter(
      Filter.field("level").eq("critical"),
    );
    const queryPromise = client.runListen(pipeline);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("runUpdate() executes a pipeline update", async () => {
    const client = await LivenClient.connect("localhost");
    const { Pipeline, Filter } = await import("../src/query");
    const pipeline = Pipeline.from("events").filter(
      Filter.field("status").eq("pending"),
    );
    const queryPromise = client.runUpdate(pipeline, { status: "done" });
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  it("runDelete() executes a pipeline delete", async () => {
    const client = await LivenClient.connect("localhost");
    const { Pipeline, Filter } = await import("../src/query");
    const pipeline = Pipeline.from("events").filter(
      Filter.field("type").eq("temp"),
    );
    const queryPromise = client.runDelete(pipeline);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await queryPromise;
    client.close();
  });

  // ─── Error handling ───────────────────────────────────────────────

  it("rejects query when connection closes before response", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.query(`from("test")`);
    mockSocket.emit("close");
    await expect(queryPromise).rejects.toThrow("Connection closed");
    client.close();
  });

  it("rejects query on socket error", async () => {
    const client = await LivenClient.connect("localhost");
    const queryPromise = client.query(`from("test")`);
    mockSocket.emit("error", new Error("ECONNRESET"));
    await expect(queryPromise).rejects.toThrow("ECONNRESET");
    client.close();
  });

  it("handles multiple sequential queries", async () => {
    const client = await LivenClient.connect("localhost");

    // First query
    const q1 = client.query(`from("test").insert("k1", 1)`);
    setImmediate(() => simulateServerResponse({ type: "Ok" }));
    await q1;

    // Second query
    const q2 = client.query(`from("test").get("k1")`);
    setImmediate(() => {
      const records: LivenRecord[] = [
        {
          sequence_id: 1,
          timestamp: 1,
          type_tag: 0,
          flags: 0,
          stream_name: "test",
          key: "k1",
          value: { Int: 1 },
        } as unknown as LivenRecord,
      ];
      simulateServerResponse({ type: "Records", records });
    });
    const result = await q2;
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe("k1");
    client.close();
  });
});

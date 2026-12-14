import { Socket } from "net";
import { encodeFrame, readFrame } from "./protocol";
import { LivenRecord, LivenFrame, MemoryInput } from "./types";
import { Pipeline, Filter } from "./query";
import * as Q from "./query";

export type { LivenRecord, LivenFrame, MemoryInput } from "./types";
export { Pipeline, Filter, Q };

/**
 * LIVEN native wire protocol client.
 *
 * Connects to a Liven server over TCP and provides typed methods
 * for all query operations — same API shape as the Rust LivenClient.
 *
 * ```ts
 * const client = await LivenClient.connect("127.0.0.1:43121");
 * await client.insert("users", "u1", { name: "Alice" });
 * await client.get("users", "u1");
 * client.close();
 * ```
 */
export class LivenClient {
  private socket: Socket;
  private connected: Promise<void>;

  private constructor(socket: Socket, connected: Promise<void>) {
    this.socket = socket;
    this.connected = connected;
  }

  // ─── Connection ───────────────────────────────────────────────────

  /**
   * Connect to a Liven server over TCP.
   * Supports optional auth_key via URL query: "host:port?auth_key=xxx"
   */
  static async connect(addr: string): Promise<LivenClient> {
    let host = addr;
    let authKey: string | undefined;

    const qIdx = addr.indexOf("?");
    if (qIdx !== -1) {
      host = addr.slice(0, qIdx);
      const params = new URLSearchParams(addr.slice(qIdx + 1));
      authKey = params.get("auth_key") ?? undefined;
    }

    const [hostname, portStr] = host.split(":");
    const port = parseInt(portStr ?? "43121", 10);

    const socket = new Socket();
    const connected = new Promise<void>((resolve, reject) => {
      socket.connect(port, hostname, () => resolve());
      socket.on("error", reject);
    });

    await connected;

    // If auth key is provided, send Connect frame
    if (authKey) {
      socket.write(encodeFrame({ type: "Connect", client_id: authKey }));
      const response = await readFrame(socket);
      if (response.type === "Err") {
        socket.destroy();
        throw new Error(`Authentication failed: ${response.message}`);
      }
      if (response.type !== "Ok") {
        socket.destroy();
        throw new Error(`Expected Ok during auth, got: ${response.type}`);
      }
    }

    return new LivenClient(socket, connected);
  }

  /**
   * Close the connection.
   */
  close(): void {
    this.socket.end();
  }

  // ─── Raw query execution ──────────────────────────────────────────

  /**
   * Send a raw LIVEN DSL string and return parsed records.
   * Used internally by all typed methods.
   */
  async query(dsl: string): Promise<LivenRecord[]> {
    this.socket.write(encodeFrame({ type: "Query", query: dsl }));
    const frame = await readFrame(this.socket);
    if (frame.type === "Err") {
      throw new Error(`Query error: ${frame.message}`);
    }
    if (frame.type === "Ok") {
      return [];
    }
    if (frame.type === "Records") {
      return frame.records;
    }
    throw new Error(`Unexpected response: ${frame.type}`);
  }

  // ─── CRUD operations ──────────────────────────────────────────────

  async insert(
    stream: string,
    key: string,
    value: unknown,
  ): Promise<LivenRecord[]> {
    return this.query(Q.insert(stream, key, value));
  }

  async upsert(
    stream: string,
    key: string,
    value: unknown,
  ): Promise<LivenRecord[]> {
    return this.query(Q.upsert(stream, key, value));
  }

  async update(
    stream: string,
    key: string,
    value: unknown,
  ): Promise<LivenRecord[]> {
    return this.query(Q.update(stream, key, value));
  }

  async delete(stream: string, key: string): Promise<LivenRecord[]> {
    return this.query(Q.del(stream, key));
  }

  async get(stream: string, key: string): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).get(key).build());
  }

  async clear(stream: string): Promise<LivenRecord[]> {
    return this.query(Q.clear(stream));
  }

  async dropStream(stream: string): Promise<LivenRecord[]> {
    return this.query(Q.drop(stream));
  }

  async insertMany(
    stream: string,
    batch: [string, unknown][],
  ): Promise<LivenRecord[]> {
    return this.query(Q.insertBatch(stream, batch));
  }

  async upsertMany(
    stream: string,
    batch: [string, unknown][],
  ): Promise<LivenRecord[]> {
    return this.query(Q.upsertBatch(stream, batch));
  }

  // ─── Agent memory ─────────────────────────────────────────────────

  async remember(
    stream: string,
    memory: MemoryInput,
  ): Promise<LivenRecord[]> {
    return this.query(Q.remember(stream, memory));
  }

  async recall(
    stream: string,
    embedding: number[],
    k: number,
  ): Promise<LivenRecord[]> {
    return this.query(Q.recall(stream, embedding, k));
  }

  async forget(stream: string, id: string): Promise<LivenRecord[]> {
    return this.query(Q.forget(stream, id));
  }

  async history(stream: string): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).history().build());
  }

  // ─── Metadata ─────────────────────────────────────────────────────

  async streams(): Promise<LivenRecord[]> {
    return this.query(Q.listStreams());
  }

  async status(): Promise<LivenRecord[]> {
    return this.query(Q.status());
  }

  // ─── Pipeline operations (shorthand for common single-stage pipelines) ──

  async filter(stream: string, filter: Filter): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).filter(filter).build());
  }

  async limit(stream: string, count: number): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).limit(count).build());
  }

  async count(stream: string): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).count().build());
  }

  async sort(
    stream: string,
    field: string,
    descending: boolean,
  ): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).sort(field, descending).build());
  }

  async page(
    stream: string,
    pageNumber: number,
    pageSize: number,
  ): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).page(pageNumber, pageSize).build());
  }

  async pageCursor(
    stream: string,
    cursor: string,
    pageSize: number,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).pageCursor(cursor, pageSize).build(),
    );
  }

  async map(stream: string, fields: string[]): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).map(fields).build());
  }

  async window(
    stream: string,
    durationMs: number,
    strategy: "count" | "sum" | "avg",
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).window(durationMs, strategy).build(),
    );
  }

  async group(
    stream: string,
    field: string,
    aggregations: string[],
  ): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).group(field, aggregations).build());
  }

  async distinct(stream: string, field: string): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).distinct(field).build());
  }

  async vectorFilter(
    stream: string,
    field: string,
    queryVector: number[],
    threshold: number,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).vectorFilter(field, queryVector, threshold).build(),
    );
  }

  async vectorSearch(
    stream: string,
    field: string,
    queryVector: number[],
    topK: number,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).vectorSearch(field, queryVector, topK).build(),
    );
  }

  async enrich(
    stream: string,
    sourceStream: string,
    joinKey: string,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).enrich(sourceStream, joinKey).build(),
    );
  }

  async correlate(
    stream: string,
    sourceStream: string,
    joinKey: string,
    withinMs: number,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).correlate(sourceStream, joinKey, withinMs).build(),
    );
  }

  async chain(
    stream: string,
    targetStream: string,
    joinKey: string,
  ): Promise<LivenRecord[]> {
    return this.query(
      Pipeline.from(stream).chain(targetStream, joinKey).build(),
    );
  }

  async sequence(
    stream: string,
    steps: Filter[],
    withinMs: number,
  ): Promise<LivenRecord[]> {
    return this.query(Pipeline.from(stream).sequence(steps, withinMs).build());
  }

  // ─── Administration ───────────────────────────────────────────────

  async explain(dsl: string): Promise<LivenRecord[]> {
    return this.query(Q.explain(dsl));
  }

  async backup(name: string): Promise<LivenRecord[]> {
    return this.query(Q.backup(name));
  }

  async shredTenant(tenant: string): Promise<LivenRecord[]> {
    return this.query(Q.shredTenant(tenant));
  }

  async rotateTenantKey(tenant: string): Promise<LivenRecord[]> {
    return this.query(Q.rotateTenantKey(tenant));
  }

  // ─── Pipeline builder execution ───────────────────────────────────

  async run(pipeline: Pipeline): Promise<LivenRecord[]> {
    return this.query(pipeline.build());
  }

  async runListen(pipeline: Pipeline): Promise<LivenRecord[]> {
    return this.query(pipeline.buildListen());
  }

  async runUpdate(
    pipeline: Pipeline,
    updateValue: unknown,
  ): Promise<LivenRecord[]> {
    return this.query(pipeline.buildUpdate(updateValue));
  }

  async runDelete(pipeline: Pipeline): Promise<LivenRecord[]> {
    return this.query(pipeline.buildDelete());
  }
}

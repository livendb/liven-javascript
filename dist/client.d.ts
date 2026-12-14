import { LivenRecord, MemoryInput } from "./types";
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
export declare class LivenClient {
    private socket;
    private connected;
    private constructor();
    /**
     * Connect to a Liven server over TCP.
     * Supports optional auth_key via URL query: "host:port?auth_key=xxx"
     */
    static connect(addr: string): Promise<LivenClient>;
    /**
     * Close the connection.
     */
    close(): void;
    /**
     * Send a raw LIVEN DSL string and return parsed records.
     * Used internally by all typed methods.
     */
    query(dsl: string): Promise<LivenRecord[]>;
    insert(stream: string, key: string, value: unknown): Promise<LivenRecord[]>;
    upsert(stream: string, key: string, value: unknown): Promise<LivenRecord[]>;
    update(stream: string, key: string, value: unknown): Promise<LivenRecord[]>;
    delete(stream: string, key: string): Promise<LivenRecord[]>;
    get(stream: string, key: string): Promise<LivenRecord[]>;
    clear(stream: string): Promise<LivenRecord[]>;
    dropStream(stream: string): Promise<LivenRecord[]>;
    insertMany(stream: string, batch: [string, unknown][]): Promise<LivenRecord[]>;
    upsertMany(stream: string, batch: [string, unknown][]): Promise<LivenRecord[]>;
    remember(stream: string, memory: MemoryInput): Promise<LivenRecord[]>;
    recall(stream: string, embedding: number[], k: number): Promise<LivenRecord[]>;
    forget(stream: string, id: string): Promise<LivenRecord[]>;
    history(stream: string): Promise<LivenRecord[]>;
    streams(): Promise<LivenRecord[]>;
    status(): Promise<LivenRecord[]>;
    filter(stream: string, filter: Filter): Promise<LivenRecord[]>;
    limit(stream: string, count: number): Promise<LivenRecord[]>;
    count(stream: string): Promise<LivenRecord[]>;
    sort(stream: string, field: string, descending: boolean): Promise<LivenRecord[]>;
    page(stream: string, pageNumber: number, pageSize: number): Promise<LivenRecord[]>;
    pageCursor(stream: string, cursor: string, pageSize: number): Promise<LivenRecord[]>;
    map(stream: string, fields: string[]): Promise<LivenRecord[]>;
    window(stream: string, durationMs: number, strategy: "count" | "sum" | "avg"): Promise<LivenRecord[]>;
    group(stream: string, field: string, aggregations: string[]): Promise<LivenRecord[]>;
    distinct(stream: string, field: string): Promise<LivenRecord[]>;
    vectorFilter(stream: string, field: string, queryVector: number[], threshold: number): Promise<LivenRecord[]>;
    vectorSearch(stream: string, field: string, queryVector: number[], topK: number): Promise<LivenRecord[]>;
    enrich(stream: string, sourceStream: string, joinKey: string): Promise<LivenRecord[]>;
    correlate(stream: string, sourceStream: string, joinKey: string, withinMs: number): Promise<LivenRecord[]>;
    chain(stream: string, targetStream: string, joinKey: string): Promise<LivenRecord[]>;
    sequence(stream: string, steps: Filter[], withinMs: number): Promise<LivenRecord[]>;
    explain(dsl: string): Promise<LivenRecord[]>;
    backup(name: string): Promise<LivenRecord[]>;
    shredTenant(tenant: string): Promise<LivenRecord[]>;
    rotateTenantKey(tenant: string): Promise<LivenRecord[]>;
    run(pipeline: Pipeline): Promise<LivenRecord[]>;
    runListen(pipeline: Pipeline): Promise<LivenRecord[]>;
    runUpdate(pipeline: Pipeline, updateValue: unknown): Promise<LivenRecord[]>;
    runDelete(pipeline: Pipeline): Promise<LivenRecord[]>;
}

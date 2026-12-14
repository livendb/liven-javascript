/**
 * @livendb/liven-client — LivenDB TypeScript client SDK
 *
 * Native wire protocol client for LivenDB.
 * Mirrors the Rust LivenClient API shape.
 *
 * ```ts
 * import { LivenClient, Pipeline, Filter } from "@livendb/liven-client";
 *
 * const client = await LivenClient.connect("127.0.0.1:43121");
 * await client.insert("users", "u1", { name: "Alice" });
 * const results = await client.get("users", "u1");
 * client.close();
 * ```
 */

export { LivenClient } from "./client";
export { Pipeline, Filter } from "./query";
export * as Q from "./query";
export type { LivenRecord, LivenFrame, DataValue, MemoryInput } from "./types";
export type {
  PipelineStage,
  Query,
  FilterExpr,
  AggregateStrategy,
  Op,
} from "./types";

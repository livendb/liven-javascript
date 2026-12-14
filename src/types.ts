// ─── Data types mirroring liven::types ────────────────────────────────

export type DataValue =
  | { type: "Null" }
  | { type: "Bool"; value: boolean }
  | { type: "Int"; value: number }
  | { type: "UInt"; value: number }
  | { type: "Float"; value: number }
  | { type: "String"; value: string }
  | { type: "Binary"; value: number[] }
  | { type: "Array"; value: DataValue[] }
  | { type: "Object"; value: Record<string, DataValue> }
  | { type: "Vector"; value: number[] };

export interface LivenRecord {
  sequence_id: number;
  timestamp: number;
  type_tag: number;
  flags: number;
  stream_name: string;
  key: string;
  value: DataValue;
}

export interface MemoryInput {
  id?: string;
  text: string;
  embedding: number[];
  metadata?: unknown;
  /** Lifetime in milliseconds. */
  ttl?: number;
}

// ─── Wire protocol frames ───────────────────────────────────────────

export type LivenFrame =
  | { type: "Query"; query: string }
  | { type: "Records"; records: LivenRecord[] }
  | { type: "Connect"; client_id: string; protocol_version?: number }
  | { type: "Ok" }
  | { type: "Err"; message: string }
  | { type: "Vector"; values: number[] };

// ─── Query representation (for to_dsl_string) ───────────────────────

export type PipelineStage = {
  kind: string;
  [key: string]: unknown;
};

export interface Query {
  kind:
    | "Pipeline"
    | "Insert"
    | "InsertBatch"
    | "Upsert"
    | "UpsertBatch"
    | "Update"
    | "DeleteKey"
    | "Remember"
    | "Forget"
    | "Empty"
    | "Drop"
    | "Backup"
    | "ShredTenant"
    | "RotateTenantKey"
    | "ListStreams"
    | "Status"
    | "Listen"
    | "Explain"
    | "PipelineUpdate"
    | "PipelineDelete";
  [key: string]: unknown;
}

// ─── Aggregate strategies ───────────────────────────────────────────

export type AggregateStrategy = "count" | "sum" | "avg";

// ─── Operator strings (for Filter DSL) ──────────────────────────────

export type Op =
  | "=="
  | "!="
  | ">"
  | "<"
  | ">="
  | "<="
  | "in"
  | "startsWith"
  | "contains"
  | "endsWith"
  | "between";

// ─── Filter expression (for DSL serialization) ──────────────────────

export interface FilterExpr {
  kind: "Simple" | "And" | "Or" | "Not";
  field?: string;
  operator?: Op;
  value?: unknown;
  left?: FilterExpr;
  right?: FilterExpr;
  expr?: FilterExpr;
}

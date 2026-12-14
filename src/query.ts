// ─── DSL string builders ────────────────────────────────────────────
// Mirrors the to_dsl_string() logic in liven/src/types.rs
// so the server receives standard LIVEN DSL strings over the wire.

import {
  PipelineStage,
  FilterExpr,
  AggregateStrategy,
  Op,
  MemoryInput,
} from "./types";

function quote(value: string): string {
  return JSON.stringify(value);
}

function vectorToDsl(vector: number[]): string {
  return `[${vector.join(", ")}]`;
}

// ─── Query constructors ─────────────────────────────────────────────

export function insert(stream: string, key: string, value: unknown): string {
  const val = JSON.stringify(value);
  return `from(${quote(stream)}).insert(${quote(key)}, ${val})`;
}

export function upsert(stream: string, key: string, value: unknown): string {
  const val = JSON.stringify(value);
  return `from(${quote(stream)}).upsert(${quote(key)}, ${val})`;
}

export function update(stream: string, key: string, value: unknown): string {
  const val = JSON.stringify(value);
  return `from(${quote(stream)}).update(${quote(key)}, ${val})`;
}

export function del(stream: string, key: string): string {
  return `from(${quote(stream)}).delete(${quote(key)})`;
}

export function clear(stream: string): string {
  return `from(${quote(stream)}).empty()`;
}

export function drop(stream: string): string {
  return `drop(${quote(stream)})`;
}

export function insertBatch(
  stream: string,
  batch: [string, unknown][],
): string {
  const items = batch
    .map(([k, v]) => `[${quote(k)}, ${JSON.stringify(v)}]`)
    .join(", ");
  return `from(${quote(stream)}).insert([${items}])`;
}

export function upsertBatch(
  stream: string,
  batch: [string, unknown][],
): string {
  const items = batch
    .map(([k, v]) => `[${quote(k)}, ${JSON.stringify(v)}]`)
    .join(", ");
  return `from(${quote(stream)}).upsert([${items}])`;
}

export function remember(stream: string, memory: MemoryInput): string {
  return `from(${quote(stream)}).remember(${JSON.stringify(memory)})`;
}

export function forget(stream: string, id: string): string {
  return `from(${quote(stream)}).forget(${quote(id)})`;
}

export function recall(
  stream: string,
  embedding: number[],
  k: number,
): string {
  return `from(${quote(stream)}) | recall(${vectorToDsl(embedding)}, ${k})`;
}

export function explain(query: string): string {
  return `explain('${query}')`;
}

export function backup(name: string): string {
  return `backup(${quote(name)})`;
}

export function shredTenant(tenant: string): string {
  return `shred_tenant(${quote(tenant)})`;
}

export function rotateTenantKey(tenant: string): string {
  return `rotate_tenant_key(${quote(tenant)})`;
}

export function listStreams(): string {
  return "streams()";
}

export function status(): string {
  return "status()";
}

// ─── Pipeline builder ───────────────────────────────────────────────

export class Pipeline {
  private stages: PipelineStage[];

  private constructor(stages: PipelineStage[]) {
    this.stages = stages;
  }

  static from(stream: string): Pipeline {
    return new Pipeline([{ kind: "From", stream_name: stream }]);
  }

  // ─── Stages ───────────────────────────────────────────────────────

  filter(filter: Filter): Pipeline {
    this.stages.push({ kind: "Filter", expr: filter.build() });
    return this;
  }

  get(key: string): Pipeline {
    this.stages.push({ kind: "Get", key });
    return this;
  }

  map(fields: string[]): Pipeline {
    this.stages.push({ kind: "Map", projections: fields });
    return this;
  }

  window(durationMs: number, strategy: AggregateStrategy): Pipeline {
    this.stages.push({ kind: "Window", duration_ms: durationMs, strategy });
    return this;
  }

  limit(count: number): Pipeline {
    this.stages.push({ kind: "Limit", count });
    return this;
  }

  sort(field: string, descending: boolean): Pipeline {
    this.stages.push({ kind: "Sort", field, descending });
    return this;
  }

  page(pageNumber: number, pageSize: number): Pipeline {
    this.stages.push({
      kind: "Page",
      page_number: pageNumber,
      page_size: pageSize,
    });
    return this;
  }

  pageCursor(cursor: string, pageSize: number): Pipeline {
    this.stages.push({ kind: "PageCursor", cursor, page_size: pageSize });
    return this;
  }

  count(): Pipeline {
    this.stages.push({ kind: "Count" });
    return this;
  }

  group(field: string, aggregations: string[]): Pipeline {
    this.stages.push({ kind: "Group", field, aggregations });
    return this;
  }

  correlate(sourceStream: string, joinKey: string, withinMs: number): Pipeline {
    this.stages.push({
      kind: "Correlate",
      source_stream: sourceStream,
      join_key: joinKey,
      within_ms: withinMs,
    });
    return this;
  }

  sequence(steps: Filter[], withinMs: number): Pipeline {
    this.stages.push({
      kind: "Sequence",
      steps: steps.map((f) => f.build()),
      within_ms: withinMs,
    });
    return this;
  }

  chain(targetStream: string, joinKey: string): Pipeline {
    this.stages.push({
      kind: "Chain",
      target_stream: targetStream,
      join_key: joinKey,
    });
    return this;
  }

  distinct(field: string): Pipeline {
    this.stages.push({ kind: "Distinct", field });
    return this;
  }

  enrich(sourceStream: string, joinKey: string): Pipeline {
    this.stages.push({
      kind: "Enrich",
      source_stream: sourceStream,
      join_key: joinKey,
    });
    return this;
  }

  vectorFilter(
    field: string,
    queryVector: number[],
    threshold: number,
  ): Pipeline {
    this.stages.push({
      kind: "VectorFilter",
      field,
      query_vector: queryVector,
      threshold,
    });
    return this;
  }

  vectorSearch(
    field: string,
    queryVector: number[],
    topK: number,
  ): Pipeline {
    this.stages.push({
      kind: "VectorSearch",
      field,
      query_vector: queryVector,
      top_k: topK,
    });
    return this;
  }

  recall(query: number[], k: number): Pipeline {
    this.stages.push({ kind: "Recall", query, k });
    return this;
  }

  history(): Pipeline {
    this.stages.push({ kind: "History" });
    return this;
  }

  // ─── Build variants ───────────────────────────────────────────────

  build(): string {
    if (this.stages.length === 0) return "";
    const parts = this.stages.map(stageToDsl);
    return parts.join(" | ");
  }

  buildListen(): string {
    return this.build() + " .listen()";
  }

  buildUpdate(updateValue: unknown): string {
    const val = JSON.stringify(updateValue);
    return `${this.build()} .update(${val})`;
  }

  buildDelete(): string {
    return `${this.build()} .delete()`;
  }
}

// ─── Filter builder ─────────────────────────────────────────────────

export class Filter {
  private expr: FilterExpr;

  /** @internal */
  constructor(expr: FilterExpr) {
    this.expr = expr;
  }

  static field(name: string): FieldFilter {
    return new FieldFilter(name);
  }

  static and(filters: Filter[]): Filter {
    let expr: FilterExpr = filters[0].expr;
    for (let i = 1; i < filters.length; i++) {
      expr = { kind: "And", left: expr, right: filters[i].expr };
    }
    return new Filter(expr);
  }

  static or(filters: Filter[]): Filter {
    let expr: FilterExpr = filters[0].expr;
    for (let i = 1; i < filters.length; i++) {
      expr = { kind: "Or", left: expr, right: filters[i].expr };
    }
    return new Filter(expr);
  }

  static not(filter: Filter): Filter {
    return new Filter({ kind: "Not", expr: filter.expr });
  }

  build(): FilterExpr {
    return this.expr;
  }
}

// ─── Field filter builder ───────────────────────────────────────────

export class FieldFilter {
  private field: string;

  constructor(field: string) {
    this.field = field;
  }

  eq(value: unknown): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "==",
      value,
    });
  }

  ne(value: unknown): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "!=",
      value,
    });
  }

  gt(value: number): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: ">",
      value,
    });
  }

  lt(value: number): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "<",
      value,
    });
  }

  gte(value: number): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: ">=",
      value,
    });
  }

  lte(value: number): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "<=",
      value,
    });
  }

  contains(value: string): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "contains",
      value,
    });
  }

  startsWith(value: string): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "startsWith",
      value,
    });
  }

  endsWith(value: string): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "endsWith",
      value,
    });
  }

  between(low: number, high: number): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "between",
      value: [low, high],
    });
  }

  in(values: unknown[]): Filter {
    return new Filter({
      kind: "Simple",
      field: this.field,
      operator: "in",
      value: values,
    });
  }
}

// ─── DSL serialization helpers ──────────────────────────────────────

function stageToDsl(stage: PipelineStage): string {
  switch (stage.kind) {
    case "From":
      return `from("${stage.stream_name}")`;
    case "Filter":
      return `filter(${filterExprToDsl(stage.expr as FilterExpr)})`;
    case "VectorFilter": {
      const vec = vectorToDsl(stage.query_vector as number[]);
      return `vector_filter(${stage.field}, ${vec}, ${stage.threshold})`;
    }
    case "VectorSearch": {
      const vec = vectorToDsl(stage.query_vector as number[]);
      return `vector_search(${stage.field}, ${vec}, ${stage.top_k})`;
    }
    case "Recall":
      return `recall(${vectorToDsl(stage.query as number[])}, ${stage.k})`;
    case "History":
      return "history()";
    case "Get":
      return `get(${quote(stage.key as string)})`;
    case "Map":
      return `map(${(stage.projections as string[]).join(", ")})`;
    case "Window":
      return `window(${stage.duration_ms}, ${stage.strategy})`;
    case "Limit":
      return `limit(${stage.count})`;
    case "Count":
      return "count()";
    case "Sort":
      return `sort(${stage.field}, ${stage.descending ? "desc" : "asc"})`;
    case "Page":
      return `page(${stage.page_number}, ${stage.page_size})`;
    case "PageCursor":
      return `page(cursor(${quote(stage.cursor as string)}), ${stage.page_size})`;
    case "Group": {
      const aggregations = (stage.aggregations as string[]).map((agg) =>
        agg.includes("(") ? agg : `${agg}()`,
      );
      return `group(${stage.field}, ${aggregations.join(", ")})`;
    }
    case "Correlate":
      return `correlate(${quote(stage.source_stream as string)}, ${quote(stage.join_key as string)}, within: ${stage.within_ms})`;
    case "Chain":
      return `chain(${quote(stage.target_stream as string)}, ${quote(stage.join_key as string)})`;
    case "Distinct":
      return `distinct(${stage.field})`;
    case "Enrich":
      return `enrich(${quote(stage.source_stream as string)}, ${quote(stage.join_key as string)})`;
    case "Sequence": {
      const steps = stage.steps as FilterExpr[];
      const body = steps
        .map((step, index) =>
          index === 0
            ? filterExprToDsl(step)
            : `then: ${filterExprToDsl(step)}`,
        )
        .join(", ");
      return `sequence(${body}, within: ${stage.within_ms})`;
    }
    default:
      return `${stage.kind}()`;
  }
}

function filterExprToDsl(expr: FilterExpr): string {
  switch (expr.kind) {
    case "Simple":
      return `${expr.field} ${expr.operator} ${valueToDsl(expr.value)}`;
    case "And":
      return `${filterExprToDsl(expr.left!)} and ${filterExprToDsl(expr.right!)}`;
    case "Or":
      return `${filterExprToDsl(expr.left!)} or ${filterExprToDsl(expr.right!)}`;
    case "Not":
      return `not(${filterExprToDsl(expr.expr!)})`;
  }
}

function valueToDsl(v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (typeof v === "string") return `"${v}"`;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `[${v.map(valueToDsl).join(", ")}]`;
  return JSON.stringify(v);
}

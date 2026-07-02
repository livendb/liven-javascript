"use strict";
// ─── DSL string builders ────────────────────────────────────────────
// Mirrors the to_dsl_string() logic in liven/src/types.rs
// so the server receives standard LIVEN DSL strings over the wire.
Object.defineProperty(exports, "__esModule", { value: true });
exports.FieldFilter = exports.Filter = exports.Pipeline = void 0;
exports.insert = insert;
exports.upsert = upsert;
exports.update = update;
exports.del = del;
exports.clear = clear;
exports.drop = drop;
exports.insertBatch = insertBatch;
exports.upsertBatch = upsertBatch;
exports.listStreams = listStreams;
exports.status = status;
// ─── Query constructors ─────────────────────────────────────────────
function insert(stream, key, value) {
    const val = JSON.stringify(value);
    return `from("${stream}").insert("${key}", ${val})`;
}
function upsert(stream, key, value) {
    const val = JSON.stringify(value);
    return `from("${stream}").upsert("${key}", ${val})`;
}
function update(stream, key, value) {
    const val = JSON.stringify(value);
    return `from("${stream}").update("${key}", ${val})`;
}
function del(stream, key) {
    return `from("${stream}").delete("${key}")`;
}
function clear(stream) {
    return `from("${stream}").empty()`;
}
function drop(stream) {
    return `from("${stream}").drop()`;
}
function insertBatch(stream, batch) {
    const items = batch
        .map(([k, v]) => `("${k}", ${JSON.stringify(v)})`)
        .join(", ");
    return `from("${stream}").insert_batch([${items}])`;
}
function upsertBatch(stream, batch) {
    const items = batch
        .map(([k, v]) => `("${k}", ${JSON.stringify(v)})`)
        .join(", ");
    return `from("${stream}").upsert_batch([${items}])`;
}
function listStreams() {
    return "streams()";
}
function status() {
    return "status()";
}
// ─── Pipeline builder ───────────────────────────────────────────────
class Pipeline {
    stages;
    constructor(stages) {
        this.stages = stages;
    }
    static from(stream) {
        return new Pipeline([{ kind: "From", stream_name: stream }]);
    }
    // ─── Stages ───────────────────────────────────────────────────────
    filter(filter) {
        this.stages.push({ kind: "Filter", expr: filter.build() });
        return this;
    }
    get(key) {
        this.stages.push({ kind: "Get", key });
        return this;
    }
    map(fields) {
        this.stages.push({ kind: "Map", projections: fields });
        return this;
    }
    window(durationMs, strategy) {
        this.stages.push({ kind: "Window", duration_ms: durationMs, strategy });
        return this;
    }
    limit(count) {
        this.stages.push({ kind: "Limit", count });
        return this;
    }
    sort(field, descending) {
        this.stages.push({ kind: "Sort", field, descending });
        return this;
    }
    page(pageNumber, pageSize) {
        this.stages.push({
            kind: "Page",
            page_number: pageNumber,
            page_size: pageSize,
        });
        return this;
    }
    pageCursor(cursor, pageSize) {
        this.stages.push({ kind: "PageCursor", cursor, page_size: pageSize });
        return this;
    }
    count() {
        this.stages.push({ kind: "Count" });
        return this;
    }
    group(field, aggregations) {
        this.stages.push({ kind: "Group", field, aggregations });
        return this;
    }
    correlate(sourceStream, joinKey, withinMs) {
        this.stages.push({
            kind: "Correlate",
            source_stream: sourceStream,
            join_key: joinKey,
            within_ms: withinMs,
        });
        return this;
    }
    sequence(steps, withinMs) {
        this.stages.push({
            kind: "Sequence",
            steps: steps.map((f) => f.build()),
            within_ms: withinMs,
        });
        return this;
    }
    chain(targetStream, joinKey) {
        this.stages.push({
            kind: "Chain",
            target_stream: targetStream,
            join_key: joinKey,
        });
        return this;
    }
    distinct(field) {
        this.stages.push({ kind: "Distinct", field });
        return this;
    }
    enrich(sourceStream, joinKey) {
        this.stages.push({
            kind: "Enrich",
            source_stream: sourceStream,
            join_key: joinKey,
        });
        return this;
    }
    vectorFilter(field, queryVector, threshold) {
        this.stages.push({
            kind: "VectorFilter",
            field,
            query_vector: queryVector,
            threshold,
        });
        return this;
    }
    // ─── Build variants ───────────────────────────────────────────────
    build() {
        if (this.stages.length === 0)
            return "";
        const parts = this.stages.map(stageToDsl);
        return parts.join(" | ");
    }
    buildListen() {
        return this.build() + " .listen()";
    }
    buildUpdate(updateValue) {
        const val = JSON.stringify(updateValue);
        return `${this.build()} | update(${val})`;
    }
    buildDelete() {
        return `${this.build()} | delete()`;
    }
}
exports.Pipeline = Pipeline;
// ─── Filter builder ─────────────────────────────────────────────────
class Filter {
    expr;
    /** @internal */
    constructor(expr) {
        this.expr = expr;
    }
    static field(name) {
        return new FieldFilter(name);
    }
    static and(filters) {
        let expr = filters[0].expr;
        for (let i = 1; i < filters.length; i++) {
            expr = { kind: "And", left: expr, right: filters[i].expr };
        }
        return new Filter(expr);
    }
    static or(filters) {
        let expr = filters[0].expr;
        for (let i = 1; i < filters.length; i++) {
            expr = { kind: "Or", left: expr, right: filters[i].expr };
        }
        return new Filter(expr);
    }
    static not(filter) {
        return new Filter({ kind: "Not", expr: filter.expr });
    }
    build() {
        return this.expr;
    }
}
exports.Filter = Filter;
// ─── Field filter builder ───────────────────────────────────────────
class FieldFilter {
    field;
    constructor(field) {
        this.field = field;
    }
    eq(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "==",
            value,
        });
    }
    ne(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "!=",
            value,
        });
    }
    gt(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: ">",
            value,
        });
    }
    lt(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "<",
            value,
        });
    }
    gte(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: ">=",
            value,
        });
    }
    lte(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "<=",
            value,
        });
    }
    contains(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "contains",
            value,
        });
    }
    startsWith(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "startsWith",
            value,
        });
    }
    endsWith(value) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "endsWith",
            value,
        });
    }
    between(low, high) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "between",
            value: [low, high],
        });
    }
    in(values) {
        return new Filter({
            kind: "Simple",
            field: this.field,
            operator: "in",
            value: values,
        });
    }
}
exports.FieldFilter = FieldFilter;
// ─── DSL serialization helpers ──────────────────────────────────────
function stageToDsl(stage) {
    switch (stage.kind) {
        case "From":
            return `from("${stage.stream_name}")`;
        case "Filter":
            return `filter(${filterExprToDsl(stage.expr)})`;
        case "VectorFilter": {
            const vec = stage.query_vector.join(", ");
            return `vector_filter("${stage.field}", [${vec}], ${stage.threshold})`;
        }
        case "Get":
            return `get("${stage.key}")`;
        case "Map":
            return `map(${stage.projections.join(", ")})`;
        case "Window":
            return `window(${stage.duration_ms}, ${stage.strategy})`;
        case "Limit":
            return `limit(${stage.count})`;
        case "Count":
            return "count()";
        case "Sort":
            return `sort(${stage.field} ${stage.descending ? "desc" : "asc"})`;
        case "Page":
            return `page(${stage.page_number}, ${stage.page_size})`;
        case "PageCursor":
            return `page_cursor("${stage.cursor}", ${stage.page_size})`;
        case "Group":
            return `group(${stage.field}, ${stage.aggregations.join(", ")})`;
        case "Correlate":
            return `correlate("${stage.source_stream}", ${stage.join_key}, ${stage.within_ms})`;
        case "Chain":
            return `chain("${stage.target_stream}", ${stage.join_key})`;
        case "Distinct":
            return `distinct(${stage.field})`;
        case "Enrich":
            return `enrich("${stage.source_stream}", ${stage.join_key})`;
        case "Sequence": {
            const steps = stage.steps
                .map(filterExprToDsl)
                .join(", ");
            return `sequence([${steps}], ${stage.within_ms})`;
        }
        default:
            return `${stage.kind}()`;
    }
}
function filterExprToDsl(expr) {
    switch (expr.kind) {
        case "Simple":
            return `${expr.field} ${expr.operator} ${valueToDsl(expr.value)}`;
        case "And":
            return `${filterExprToDsl(expr.left)} and ${filterExprToDsl(expr.right)}`;
        case "Or":
            return `${filterExprToDsl(expr.left)} or ${filterExprToDsl(expr.right)}`;
        case "Not":
            return `not(${filterExprToDsl(expr.expr)})`;
    }
}
function valueToDsl(v) {
    if (v === null || v === undefined)
        return "null";
    if (typeof v === "string")
        return `"${v}"`;
    if (typeof v === "number" || typeof v === "boolean")
        return String(v);
    if (Array.isArray(v))
        return `[${v.map(valueToDsl).join(", ")}]`;
    return JSON.stringify(v);
}

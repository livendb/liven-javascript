import { FilterExpr, AggregateStrategy, MemoryInput } from "./types";
export declare function insert(stream: string, key: string, value: unknown): string;
export declare function upsert(stream: string, key: string, value: unknown): string;
export declare function update(stream: string, key: string, value: unknown): string;
export declare function del(stream: string, key: string): string;
export declare function clear(stream: string): string;
export declare function drop(stream: string): string;
export declare function insertBatch(stream: string, batch: [string, unknown][]): string;
export declare function upsertBatch(stream: string, batch: [string, unknown][]): string;
export declare function remember(stream: string, memory: MemoryInput): string;
export declare function forget(stream: string, id: string): string;
export declare function recall(stream: string, embedding: number[], k: number): string;
export declare function explain(query: string): string;
export declare function backup(name: string): string;
export declare function shredTenant(tenant: string): string;
export declare function rotateTenantKey(tenant: string): string;
export declare function listStreams(): string;
export declare function status(): string;
export declare class Pipeline {
    private stages;
    private constructor();
    static from(stream: string): Pipeline;
    filter(filter: Filter): Pipeline;
    get(key: string): Pipeline;
    map(fields: string[]): Pipeline;
    window(durationMs: number, strategy: AggregateStrategy): Pipeline;
    limit(count: number): Pipeline;
    sort(field: string, descending: boolean): Pipeline;
    page(pageNumber: number, pageSize: number): Pipeline;
    pageCursor(cursor: string, pageSize: number): Pipeline;
    count(): Pipeline;
    group(field: string, aggregations: string[]): Pipeline;
    correlate(sourceStream: string, joinKey: string, withinMs: number): Pipeline;
    sequence(steps: Filter[], withinMs: number): Pipeline;
    chain(targetStream: string, joinKey: string): Pipeline;
    distinct(field: string): Pipeline;
    enrich(sourceStream: string, joinKey: string): Pipeline;
    vectorFilter(field: string, queryVector: number[], threshold: number): Pipeline;
    vectorSearch(field: string, queryVector: number[], topK: number): Pipeline;
    recall(query: number[], k: number): Pipeline;
    history(): Pipeline;
    build(): string;
    buildListen(): string;
    buildUpdate(updateValue: unknown): string;
    buildDelete(): string;
}
export declare class Filter {
    private expr;
    /** @internal */
    constructor(expr: FilterExpr);
    static field(name: string): FieldFilter;
    static and(filters: Filter[]): Filter;
    static or(filters: Filter[]): Filter;
    static not(filter: Filter): Filter;
    build(): FilterExpr;
}
export declare class FieldFilter {
    private field;
    constructor(field: string);
    eq(value: unknown): Filter;
    ne(value: unknown): Filter;
    gt(value: number): Filter;
    lt(value: number): Filter;
    gte(value: number): Filter;
    lte(value: number): Filter;
    contains(value: string): Filter;
    startsWith(value: string): Filter;
    endsWith(value: string): Filter;
    between(low: number, high: number): Filter;
    in(values: unknown[]): Filter;
}

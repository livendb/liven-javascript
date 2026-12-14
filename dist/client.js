"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.LivenClient = exports.Q = exports.Filter = exports.Pipeline = void 0;
const net_1 = require("net");
const protocol_1 = require("./protocol");
const query_1 = require("./query");
Object.defineProperty(exports, "Pipeline", { enumerable: true, get: function () { return query_1.Pipeline; } });
Object.defineProperty(exports, "Filter", { enumerable: true, get: function () { return query_1.Filter; } });
const Q = __importStar(require("./query"));
exports.Q = Q;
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
class LivenClient {
    socket;
    connected;
    constructor(socket, connected) {
        this.socket = socket;
        this.connected = connected;
    }
    // ─── Connection ───────────────────────────────────────────────────
    /**
     * Connect to a Liven server over TCP.
     * Supports optional auth_key via URL query: "host:port?auth_key=xxx"
     */
    static async connect(addr) {
        let host = addr;
        let authKey;
        const qIdx = addr.indexOf("?");
        if (qIdx !== -1) {
            host = addr.slice(0, qIdx);
            const params = new URLSearchParams(addr.slice(qIdx + 1));
            authKey = params.get("auth_key") ?? undefined;
        }
        const [hostname, portStr] = host.split(":");
        const port = parseInt(portStr ?? "43121", 10);
        const socket = new net_1.Socket();
        const connected = new Promise((resolve, reject) => {
            socket.connect(port, hostname, () => resolve());
            socket.on("error", reject);
        });
        await connected;
        // If auth key is provided, send Connect frame
        if (authKey) {
            socket.write((0, protocol_1.encodeFrame)({ type: "Connect", client_id: authKey }));
            const response = await (0, protocol_1.readFrame)(socket);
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
    close() {
        this.socket.end();
    }
    // ─── Raw query execution ──────────────────────────────────────────
    /**
     * Send a raw LIVEN DSL string and return parsed records.
     * Used internally by all typed methods.
     */
    async query(dsl) {
        this.socket.write((0, protocol_1.encodeFrame)({ type: "Query", query: dsl }));
        const frame = await (0, protocol_1.readFrame)(this.socket);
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
    async insert(stream, key, value) {
        return this.query(Q.insert(stream, key, value));
    }
    async upsert(stream, key, value) {
        return this.query(Q.upsert(stream, key, value));
    }
    async update(stream, key, value) {
        return this.query(Q.update(stream, key, value));
    }
    async delete(stream, key) {
        return this.query(Q.del(stream, key));
    }
    async get(stream, key) {
        return this.query(query_1.Pipeline.from(stream).get(key).build());
    }
    async clear(stream) {
        return this.query(Q.clear(stream));
    }
    async dropStream(stream) {
        return this.query(Q.drop(stream));
    }
    async insertMany(stream, batch) {
        return this.query(Q.insertBatch(stream, batch));
    }
    async upsertMany(stream, batch) {
        return this.query(Q.upsertBatch(stream, batch));
    }
    // ─── Agent memory ─────────────────────────────────────────────────
    async remember(stream, memory) {
        return this.query(Q.remember(stream, memory));
    }
    async recall(stream, embedding, k) {
        return this.query(Q.recall(stream, embedding, k));
    }
    async forget(stream, id) {
        return this.query(Q.forget(stream, id));
    }
    async history(stream) {
        return this.query(query_1.Pipeline.from(stream).history().build());
    }
    // ─── Metadata ─────────────────────────────────────────────────────
    async streams() {
        return this.query(Q.listStreams());
    }
    async status() {
        return this.query(Q.status());
    }
    // ─── Pipeline operations (shorthand for common single-stage pipelines) ──
    async filter(stream, filter) {
        return this.query(query_1.Pipeline.from(stream).filter(filter).build());
    }
    async limit(stream, count) {
        return this.query(query_1.Pipeline.from(stream).limit(count).build());
    }
    async count(stream) {
        return this.query(query_1.Pipeline.from(stream).count().build());
    }
    async sort(stream, field, descending) {
        return this.query(query_1.Pipeline.from(stream).sort(field, descending).build());
    }
    async page(stream, pageNumber, pageSize) {
        return this.query(query_1.Pipeline.from(stream).page(pageNumber, pageSize).build());
    }
    async pageCursor(stream, cursor, pageSize) {
        return this.query(query_1.Pipeline.from(stream).pageCursor(cursor, pageSize).build());
    }
    async map(stream, fields) {
        return this.query(query_1.Pipeline.from(stream).map(fields).build());
    }
    async window(stream, durationMs, strategy) {
        return this.query(query_1.Pipeline.from(stream).window(durationMs, strategy).build());
    }
    async group(stream, field, aggregations) {
        return this.query(query_1.Pipeline.from(stream).group(field, aggregations).build());
    }
    async distinct(stream, field) {
        return this.query(query_1.Pipeline.from(stream).distinct(field).build());
    }
    async vectorFilter(stream, field, queryVector, threshold) {
        return this.query(query_1.Pipeline.from(stream).vectorFilter(field, queryVector, threshold).build());
    }
    async vectorSearch(stream, field, queryVector, topK) {
        return this.query(query_1.Pipeline.from(stream).vectorSearch(field, queryVector, topK).build());
    }
    async enrich(stream, sourceStream, joinKey) {
        return this.query(query_1.Pipeline.from(stream).enrich(sourceStream, joinKey).build());
    }
    async correlate(stream, sourceStream, joinKey, withinMs) {
        return this.query(query_1.Pipeline.from(stream).correlate(sourceStream, joinKey, withinMs).build());
    }
    async chain(stream, targetStream, joinKey) {
        return this.query(query_1.Pipeline.from(stream).chain(targetStream, joinKey).build());
    }
    async sequence(stream, steps, withinMs) {
        return this.query(query_1.Pipeline.from(stream).sequence(steps, withinMs).build());
    }
    // ─── Administration ───────────────────────────────────────────────
    async explain(dsl) {
        return this.query(Q.explain(dsl));
    }
    async backup(name) {
        return this.query(Q.backup(name));
    }
    async shredTenant(tenant) {
        return this.query(Q.shredTenant(tenant));
    }
    async rotateTenantKey(tenant) {
        return this.query(Q.rotateTenantKey(tenant));
    }
    // ─── Pipeline builder execution ───────────────────────────────────
    async run(pipeline) {
        return this.query(pipeline.build());
    }
    async runListen(pipeline) {
        return this.query(pipeline.buildListen());
    }
    async runUpdate(pipeline, updateValue) {
        return this.query(pipeline.buildUpdate(updateValue));
    }
    async runDelete(pipeline) {
        return this.query(pipeline.buildDelete());
    }
}
exports.LivenClient = LivenClient;

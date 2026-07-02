"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readFrame = readFrame;
exports.encodeFrame = encodeFrame;
const msgpack_1 = require("@msgpack/msgpack");
// ─── Wire protocol constants ────────────────────────────────────────
// Frame format: [version: u8][length: u32 BE][discriminator: u8][payload]
//   version = 0x01
//   discriminator: 0x02 = msgpack frame, 0x03 = vector frame
const PROTOCOL_VERSION = 0x01;
const DISCRIMINATOR_MSGPACK = 0x02;
const DISCRIMINATOR_VECTOR = 0x03;
/**
 * Read one complete frame from the socket.
 * Returns the decoded LivenFrame, or null if more data is needed.
 */
function readFrame(socket) {
    return new Promise((resolve, reject) => {
        let buf = Buffer.alloc(0);
        const onData = (chunk) => {
            buf = Buffer.concat([buf, chunk]);
            // Version 1 frame: at least 5 bytes (version + length)
            if (buf.length < 5)
                return;
            const version = buf[0];
            if (version !== PROTOCOL_VERSION) {
                // Try legacy v0: 4-byte length prefix
                if (buf.length < 4)
                    return;
                const legacyLen = buf.readUInt32BE(0);
                if (buf.length < 4 + legacyLen)
                    return;
                const payload = buf.subarray(4, 4 + legacyLen);
                cleanup();
                try {
                    resolve(decodePayload(payload));
                }
                catch (e) {
                    reject(e);
                }
                return;
            }
            const frameLen = buf.readUInt32BE(1);
            if (buf.length < 5 + frameLen)
                return;
            const payload = buf.subarray(5, 5 + frameLen);
            cleanup();
            try {
                resolve(decodePayload(payload));
            }
            catch (e) {
                reject(e);
            }
        };
        const onError = (err) => {
            cleanup();
            reject(err);
        };
        const onClose = () => {
            cleanup();
            reject(new Error("Connection closed"));
        };
        const cleanup = () => {
            socket.removeListener("data", onData);
            socket.removeListener("error", onError);
            socket.removeListener("close", onClose);
        };
        socket.on("data", onData);
        socket.on("error", onError);
        socket.on("close", onClose);
    });
}
/**
 * Encode a LivenFrame into a Buffer ready to send over TCP.
 */
function encodeFrame(frame) {
    let payload;
    if (frame.type === "Vector") {
        const data = Buffer.from(frame.values.map((v) => v & 0xff));
        payload = Buffer.concat([Buffer.from([DISCRIMINATOR_VECTOR]), data]);
    }
    else {
        const serialized = Buffer.from((0, msgpack_1.encode)(frameToMsgpack(frame)));
        payload = Buffer.concat([Buffer.from([DISCRIMINATOR_MSGPACK]), serialized]);
    }
    const header = Buffer.alloc(5);
    header[0] = PROTOCOL_VERSION;
    header.writeUInt32BE(payload.length, 1);
    return Buffer.concat([header, payload]);
}
// ─── Internal helpers ───────────────────────────────────────────────
function decodePayload(payload) {
    if (payload.length === 0) {
        throw new Error("Empty frame payload");
    }
    const discriminator = payload[0];
    const data = payload.subarray(1);
    if (discriminator === DISCRIMINATOR_VECTOR) {
        return { type: "Vector", values: Array.from(data) };
    }
    // msgpack frame — Rust server uses serde externally tagged enum
    const decoded = (0, msgpack_1.decode)(data);
    // Unit variant: bare string "Ok"
    if (decoded === "Ok")
        return { type: "Ok" };
    if (typeof decoded !== "object" || decoded === null) {
        throw new Error(`Unknown frame: ${JSON.stringify(decoded)}`);
    }
    const obj = decoded;
    // Externally tagged enum: {"VariantName": value}
    if ("Query" in obj && typeof obj.Query === "string") {
        return { type: "Query", query: obj.Query };
    }
    if ("Records" in obj && Array.isArray(obj.Records)) {
        return {
            type: "Records",
            records: obj.Records.map(normalizeRecord),
        };
    }
    if ("Connect" in obj &&
        typeof obj.Connect === "object" &&
        obj.Connect !== null) {
        const c = obj.Connect;
        return {
            type: "Connect",
            client_id: c.client_id,
            protocol_version: c.protocol_version,
        };
    }
    if ("Err" in obj && typeof obj.Err === "string") {
        return { type: "Err", message: obj.Err };
    }
    throw new Error(`Unknown frame: ${JSON.stringify(decoded)}`);
}
/**
 * Normalize a Record from rmp_serde format to our internal format.
 *
 * rmp_serde serializes structs as arrays (tuples) by default:
 *   [sequence_id, timestamp, type_tag, flags, stream_name, key, value]
 *
 * And enums (DataValue) as externally tagged:
 *   {"String": "hello"}, {"Object": {"name": {"String": "Alice"}}}, "Null"
 *
 * Our internal format uses {type, value} for DataValue:
 *   {type: "String", value: "hello"}
 */
function normalizeRecord(raw) {
    if (Array.isArray(raw)) {
        // rmp_serde tuple format: [sequence_id, timestamp, type_tag, flags, stream_name, key, value]
        return {
            sequence_id: Number(raw[0]),
            timestamp: Number(raw[1]),
            type_tag: Number(raw[2]),
            flags: Number(raw[3]),
            stream_name: String(raw[4] ?? ""),
            key: String(raw[5] ?? ""),
            value: normalizeDataValue(raw[6]),
        };
    }
    // Object/map format fallback
    const r = raw;
    return {
        sequence_id: r.sequence_id,
        timestamp: r.timestamp,
        type_tag: r.type_tag,
        flags: r.flags,
        stream_name: r.stream_name,
        key: r.key,
        value: normalizeDataValue(r.value),
    };
}
function normalizeDataValue(raw) {
    // Unit variant: bare string "Null"
    if (raw === "Null")
        return { type: "Null" };
    if (raw === "Ok")
        return { type: "Null" };
    if (typeof raw !== "object" || raw === null) {
        return { type: "Null" };
    }
    const obj = raw;
    const keys = Object.keys(obj);
    if (keys.length !== 1) {
        // Check if it's already in internal format: { type: "...", value: ... }
        if (typeof obj.type === "string" && "value" in obj) {
            return raw;
        }
        // Unknown shape, store as string
        return { type: "String", value: JSON.stringify(raw) };
    }
    const variant = keys[0];
    const inner = obj[variant];
    switch (variant) {
        case "Null":
            return { type: "Null" };
        case "Bool":
            return { type: "Bool", value: Boolean(inner) };
        case "Int":
            return { type: "Int", value: Number(inner) };
        case "UInt":
            return { type: "UInt", value: Number(inner) };
        case "Float":
            return { type: "Float", value: Number(inner) };
        case "String":
            return { type: "String", value: String(inner) };
        case "Binary":
            return {
                type: "Binary",
                value: inner.map((b) => b & 0xff),
            };
        case "Array":
            return {
                type: "Array",
                value: inner.map(normalizeDataValue),
            };
        case "Object":
            if (typeof inner === "object" && inner !== null) {
                const map = {};
                for (const [k, v] of Object.entries(inner)) {
                    map[k] = normalizeDataValue(v);
                }
                return { type: "Object", value: map };
            }
            return { type: "Null" };
        case "Vector":
            return {
                type: "Vector",
                value: inner.map((n) => n & 0xff),
            };
        default:
            return { type: "String", value: JSON.stringify(raw) };
    }
}
function frameToMsgpack(frame) {
    switch (frame.type) {
        case "Query":
            return { Query: frame.query };
        case "Records":
            return { Records: frame.records };
        case "Connect":
            return {
                Connect: {
                    client_id: frame.client_id,
                    protocol_version: frame.protocol_version ?? 1,
                },
            };
        case "Ok":
            return "Ok";
        case "Err":
            return { Err: frame.message };
        case "Vector":
            return { Vector: frame.values };
    }
}

import { describe, it, expect } from "vitest";
import { encodeFrame } from "../src/protocol";
import { LivenFrame, LivenRecord } from "../src/types";

// ─── Helpers ──────────────────────────────────────────────────────────

/**
 * Parse a raw Buffer back into a JavaScript object by reversing
 * the protocol framing. Similar to readFrame() but synchronous
 * and simplified for test assertions.
 */
function decodeFrame(buffer: Buffer): LivenFrame {
  // Skip version (1 byte) and length (4 bytes) = 5 bytes header
  const discriminator = buffer[5];
  const payload = buffer.subarray(6);

  if (discriminator === 0x03) {
    return { type: "Vector", values: Array.from(payload) };
  }

  // msgpack frame — Rust server uses serde externally tagged enum
  const { decode } = require("@msgpack/msgpack");
  const decoded = decode(payload);

  // Unit variant: bare string "Ok"
  if (decoded === "Ok") return { type: "Ok" };

  if (typeof decoded !== "object" || decoded === null) {
    throw new Error(`Unknown frame: ${JSON.stringify(decoded)}`);
  }

  const obj = decoded as Record<string, unknown>;

  // Externally tagged enum: {"VariantName": value}
  if ("Query" in obj && typeof obj.Query === "string") {
    return { type: "Query", query: obj.Query };
  }
  if ("Records" in obj && Array.isArray(obj.Records)) {
    return {
      type: "Records",
      records: (obj.Records as unknown[]).map(normalizeRecord),
    };
  }
  if (
    "Connect" in obj &&
    typeof obj.Connect === "object" &&
    obj.Connect !== null
  ) {
    const c = obj.Connect as Record<string, unknown>;
    return {
      type: "Connect",
      client_id: c.client_id as string,
      protocol_version: c.protocol_version as number | undefined,
    };
  }
  if ("Err" in obj && typeof obj.Err === "string") {
    return { type: "Err", message: obj.Err };
  }

  throw new Error(`Unknown frame: ${JSON.stringify(decoded)}`);
}

function normalizeRecord(raw: unknown): LivenRecord {
  if (Array.isArray(raw)) {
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
  const r = raw as Record<string, unknown>;
  return {
    sequence_id: r.sequence_id as number,
    timestamp: r.timestamp as number,
    type_tag: r.type_tag as number,
    flags: r.flags as number,
    stream_name: r.stream_name as string,
    key: r.key as string,
    value: normalizeDataValue(r.value),
  };
}

function normalizeDataValue(raw: unknown): import("../src/types").DataValue {
  if (raw === "Null") return { type: "Null" };
  if (typeof raw !== "object" || raw === null) return { type: "Null" };
  const obj = raw as Record<string, unknown>;
  const keys = Object.keys(obj);
  if (keys.length !== 1) return { type: "String", value: JSON.stringify(raw) };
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
        value: (inner as number[]).map((b) => b & 0xff),
      };
    case "Array":
      return {
        type: "Array",
        value: (inner as unknown[]).map(normalizeDataValue),
      };
    case "Object":
      if (typeof inner === "object" && inner !== null) {
        const map: Record<string, import("../src/types").DataValue> = {};
        for (const [k, v] of Object.entries(inner as Record<string, unknown>)) {
          map[k] = normalizeDataValue(v);
        }
        return { type: "Object", value: map };
      }
      return { type: "Null" };
    case "Vector":
      return {
        type: "Vector",
        value: (inner as number[]).map((n) => n & 0xff),
      };
    default:
      return { type: "String", value: JSON.stringify(raw) };
  }
}

function getVersion(buffer: Buffer): number {
  return buffer[0];
}

function getLength(buffer: Buffer): number {
  return buffer.readUInt32BE(1);
}

// ─── encodeFrame tests ────────────────────────────────────────────────

describe("encodeFrame", () => {
  it("encodes a Query frame", () => {
    const frame: LivenFrame = {
      type: "Query",
      query: `from("events").insert("e1", {})`,
    };
    const buf = encodeFrame(frame);
    expect(getVersion(buf)).toBe(0x01);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Query");
    if (decoded.type === "Query") {
      expect(decoded.query).toContain('from("events")');
    }
  });

  it("encodes a Connect frame", () => {
    const frame: LivenFrame = { type: "Connect", client_id: "my-api-key" };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Connect");
    if (decoded.type === "Connect") {
      expect(decoded.client_id).toBe("my-api-key");
    }
  });

  it("encodes a Connect frame with protocol version", () => {
    const frame: LivenFrame = {
      type: "Connect",
      client_id: "key",
      protocol_version: 2,
    };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Connect");
    if (decoded.type === "Connect") {
      expect(decoded.protocol_version).toBe(2);
    }
  });

  it("encodes an Ok frame", () => {
    const frame: LivenFrame = { type: "Ok" };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Ok");
  });

  it("encodes an Err frame", () => {
    const frame: LivenFrame = { type: "Err", message: "Stream not found" };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Err");
    if (decoded.type === "Err") {
      expect(decoded.message).toBe("Stream not found");
    }
  });

  it("encodes a Records frame", () => {
    const records: LivenRecord[] = [
      {
        sequence_id: 1,
        timestamp: 1000,
        type_tag: 0,
        flags: 0,
        stream_name: "events",
        key: "e1",
        value: { type: "String", value: "test" },
      },
    ];
    const frame: LivenFrame = { type: "Records", records };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Records");
    if (decoded.type === "Records") {
      expect(decoded.records).toHaveLength(1);
      expect(decoded.records[0].stream_name).toBe("events");
      expect(decoded.records[0].key).toBe("e1");
    }
  });

  it("encodes a Vector frame", () => {
    const frame: LivenFrame = { type: "Vector", values: [10, 20, 30] };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    // Vector frames use a different discriminator but decode the same way
    expect(getVersion(buf)).toBe(0x01);
    // The decoded payload bytes
    expect(buf[5]).toBe(0x03); // discriminator
    expect(buf[6]).toBe(10);
    expect(buf[7]).toBe(20);
    expect(buf[8]).toBe(30);
  });

  it("encodes empty Records frame", () => {
    const frame: LivenFrame = { type: "Records", records: [] };
    const buf = encodeFrame(frame);
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Records");
    if (decoded.type === "Records") {
      expect(decoded.records).toHaveLength(0);
    }
  });
});

// ─── Frame structure tests ───────────────────────────────────────────

describe("frame structure", () => {
  it("has correct protocol version byte", () => {
    const buf = encodeFrame({ type: "Ok" });
    expect(buf[0]).toBe(0x01);
  });

  it("has correct length field matching payload size", () => {
    const buf = encodeFrame({ type: "Ok" });
    const length = buf.readUInt32BE(1);
    // Payload = 1 discriminator byte + msgpack bytes
    expect(length).toBe(buf.length - 5);
  });

  it("discriminator byte identifies msgpack frames", () => {
    const buf = encodeFrame({ type: "Ok" });
    expect(buf[5]).toBe(0x02); // msgpack discriminator
  });

  it("includes payload after header", () => {
    const buf = encodeFrame({ type: "Err", message: "err" });
    const length = buf.readUInt32BE(1);
    expect(buf.length).toBe(5 + length);
  });
});

// ─── Round-trip tests ────────────────────────────────────────────────

describe("encode round-trip", () => {
  it("Query → encode → decode preserves query string", () => {
    const original: LivenFrame = {
      type: "Query",
      query: `from("test") | filter(x == 1)`,
    };
    const buf = encodeFrame(original);
    const decoded = decodeFrame(buf);
    expect(decoded).toEqual(original);
  });

  it("Connect → encode → decode preserves client_id", () => {
    const original: LivenFrame = {
      type: "Connect",
      client_id: "secret-key-123",
    };
    const buf = encodeFrame(original);
    const decoded = decodeFrame(buf);
    // encoder always adds protocol_version: 1
    expect(decoded).toEqual({
      type: "Connect",
      client_id: "secret-key-123",
      protocol_version: 1,
    });
  });

  it("Ok → encode → decode preserves frame", () => {
    const original: LivenFrame = { type: "Ok" };
    const buf = encodeFrame(original);
    const decoded = decodeFrame(buf);
    expect(decoded).toEqual(original);
  });

  it("Err → encode → decode preserves message", () => {
    const original: LivenFrame = { type: "Err", message: "Not found" };
    const buf = encodeFrame(original);
    const decoded = decodeFrame(buf);
    expect(decoded).toEqual(original);
  });

  it("Records frame decodes from rmp_serde format", () => {
    // Simulate what the Rust server sends: rmp_serde externally tagged DataValue
    const serverFormatRecords = [
      {
        sequence_id: 42,
        timestamp: 1234567890,
        type_tag: 1,
        flags: 0,
        stream_name: "users",
        key: "u1",
        value: { Object: { name: { String: "Alice" } } },
      },
    ] as unknown[];
    // Encode as a Records frame (as the server would)
    const { encode } = require("@msgpack/msgpack");
    const discriminator = 0x02;
    const serialized = Buffer.from(encode({ Records: serverFormatRecords }));
    const payload = Buffer.concat([Buffer.from([discriminator]), serialized]);
    const header = Buffer.alloc(5);
    header[0] = 0x01;
    header.writeUInt32BE(payload.length, 1);
    const buf = Buffer.concat([header, payload]);

    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Records");
    if (decoded.type === "Records") {
      expect(decoded.records).toHaveLength(1);
      expect(decoded.records[0].stream_name).toBe("users");
      expect(decoded.records[0].key).toBe("u1");
      // After normalization, { Object: { name: { String: "Alice" } } }
      // becomes { type: "Object", value: { name: { type: "String", value: "Alice" } } }
      expect(decoded.records[0].value).toEqual({
        type: "Object",
        value: { name: { type: "String", value: "Alice" } },
      });
    }
  });

  it("Records with multiple records decodes correctly", () => {
    const serverFormatRecords = [
      {
        sequence_id: 1,
        timestamp: 100,
        type_tag: 0,
        flags: 0,
        stream_name: "s",
        key: "k1",
        value: { Int: 10 },
      },
      {
        sequence_id: 2,
        timestamp: 200,
        type_tag: 0,
        flags: 0,
        stream_name: "s",
        key: "k2",
        value: { Int: 20 },
      },
      {
        sequence_id: 3,
        timestamp: 300,
        type_tag: 0,
        flags: 0,
        stream_name: "s",
        key: "k3",
        value: { Int: 30 },
      },
    ] as unknown[];
    const { encode } = require("@msgpack/msgpack");
    const serialized = Buffer.from(encode({ Records: serverFormatRecords }));
    const payload = Buffer.concat([Buffer.from([0x02]), serialized]);
    const header = Buffer.alloc(5);
    header[0] = 0x01;
    header.writeUInt32BE(payload.length, 1);
    const buf = Buffer.concat([header, payload]);

    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Records");
    if (decoded.type === "Records") {
      expect(decoded.records).toHaveLength(3);
      expect(decoded.records[2].sequence_id).toBe(3);
      expect(decoded.records[0].value).toEqual({ type: "Int", value: 10 });
    }
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────

describe("edge cases", () => {
  it("handles empty query string", () => {
    const buf = encodeFrame({ type: "Query", query: "" });
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Query");
  });

  it("handles long query strings", () => {
    const longQuery = `from("events") | filter(x == 1) | `.repeat(100);
    const buf = encodeFrame({ type: "Query", query: longQuery });
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Query");
    if (decoded.type === "Query") {
      expect(decoded.query.length).toBe(longQuery.length);
    }
  });

  it("handles Err with empty message", () => {
    const buf = encodeFrame({ type: "Err", message: "" });
    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Err");
  });

  it("decodes Records with various DataValue types from rmp_serde format", () => {
    // Data in rmp_serde externally tagged format (what the server sends)
    const serverRecords = [
      {
        sequence_id: 1,
        timestamp: 1,
        type_tag: 0,
        flags: 0,
        stream_name: "test",
        key: "null",
        value: "Null",
      },
      {
        sequence_id: 2,
        timestamp: 2,
        type_tag: 0,
        flags: 0,
        stream_name: "test",
        key: "bool",
        value: { Bool: true },
      },
      {
        sequence_id: 3,
        timestamp: 3,
        type_tag: 0,
        flags: 0,
        stream_name: "test",
        key: "float",
        value: { Float: 3.14 },
      },
      {
        sequence_id: 4,
        timestamp: 4,
        type_tag: 0,
        flags: 0,
        stream_name: "test",
        key: "arr",
        value: { Array: [{ Int: 1 }, { Int: 2 }] },
      },
      {
        sequence_id: 5,
        timestamp: 5,
        type_tag: 0,
        flags: 0,
        stream_name: "test",
        key: "obj",
        value: { Object: { name: { String: "Alice" }, age: { Int: 30 } } },
      },
    ] as unknown[];
    const { encode } = require("@msgpack/msgpack");
    const serialized = Buffer.from(encode({ Records: serverRecords }));
    const payload = Buffer.concat([Buffer.from([0x02]), serialized]);
    const header = Buffer.alloc(5);
    header[0] = 0x01;
    header.writeUInt32BE(payload.length, 1);
    const buf = Buffer.concat([header, payload]);

    const decoded = decodeFrame(buf);
    expect(decoded.type).toBe("Records");
    if (decoded.type === "Records") {
      expect(decoded.records).toHaveLength(5);
      // Null → { type: "Null" }
      expect(decoded.records[0].value).toEqual({ type: "Null" });
      // { Bool: true } → { type: "Bool", value: true }
      expect(decoded.records[1].value).toEqual({ type: "Bool", value: true });
      // { Float: 3.14 } → { type: "Float", value: 3.14 }
      expect(decoded.records[2].value).toEqual({ type: "Float", value: 3.14 });
      // { Array: [...] } → { type: "Array", value: [...] }
      expect(decoded.records[3].value.type).toBe("Array");
      // { Object: { name: { String: "Alice" } } } → deeply nested
      expect(decoded.records[4].value).toEqual({
        type: "Object",
        value: {
          name: { type: "String", value: "Alice" },
          age: { type: "Int", value: 30 },
        },
      });
    }
  });
});

"use strict";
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
exports.Q = exports.Filter = exports.Pipeline = exports.LivenClient = void 0;
var client_1 = require("./client");
Object.defineProperty(exports, "LivenClient", { enumerable: true, get: function () { return client_1.LivenClient; } });
var query_1 = require("./query");
Object.defineProperty(exports, "Pipeline", { enumerable: true, get: function () { return query_1.Pipeline; } });
Object.defineProperty(exports, "Filter", { enumerable: true, get: function () { return query_1.Filter; } });
exports.Q = __importStar(require("./query"));

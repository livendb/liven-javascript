import { Socket } from "net";
import { LivenFrame } from "./types";
/**
 * Read one complete frame from the socket.
 * Returns the decoded LivenFrame, or null if more data is needed.
 */
export declare function readFrame(socket: Socket): Promise<LivenFrame>;
/**
 * Encode a LivenFrame into a Buffer ready to send over TCP.
 */
export declare function encodeFrame(frame: LivenFrame): Buffer;

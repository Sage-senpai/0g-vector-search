import { NodeId, ShardId, KVKeyStructure } from "../types";

/**
 * Hex-encoded key structure for storing HNSW graph data in 0G KV Layer.
 *
 * Key format: <prefix>:<shard_id>:<node_id>[:<layer>]
 *
 * Examples:
 *   vec:shard_0001:abc123          -> Raw vector data for node abc123 in shard 0001
 *   idx:shard_0001:abc123:0        -> HNSW connections at layer 0
 *   idx:shard_0001:abc123:1        -> HNSW connections at layer 1
 *   meta:shard_0001:abc123         -> Metadata for node abc123
 *   bm25:shard_0001:abc123         -> BM25 term frequencies
 *   cfg:global:entry_point         -> Global config (entry point, max level)
 *   stat:shard_0001:count          -> Shard statistics
 *
 * All keys are hex-encoded for 0G KV compatibility.
 */

const PREFIXES = {
  VECTOR: "vec",
  INDEX: "idx",
  METADATA: "meta",
  BM25: "bm25",
  CONFIG: "cfg",
  STATS: "stat",
} as const;

/**
 * Encode a string to hex for 0G KV layer compatibility.
 */
export function toHex(input: string): string {
  return Buffer.from(input, "utf-8").toString("hex");
}

/**
 * Decode a hex string back to UTF-8.
 */
export function fromHex(hex: string): string {
  return Buffer.from(hex, "hex").toString("utf-8");
}

/**
 * Build a KV key from its components.
 */
export function buildKey(structure: KVKeyStructure): string {
  const parts = [structure.prefix, structure.shardId, structure.nodeId];
  if (structure.layer !== undefined) {
    parts.push(structure.layer.toString());
  }
  return toHex(parts.join(":"));
}

/**
 * Parse a hex-encoded KV key back into its components.
 */
export function parseKey(hexKey: string): KVKeyStructure {
  const decoded = fromHex(hexKey);
  const parts = decoded.split(":");

  return {
    prefix: parts[0],
    shardId: parts[1] as ShardId,
    nodeId: parts[2] as NodeId,
    layer: parts[3] !== undefined ? parseInt(parts[3], 10) : undefined,
  };
}

/** Build a key for storing a vector's raw data */
export function vectorDataKey(shardId: ShardId, nodeId: NodeId): string {
  return buildKey({ prefix: PREFIXES.VECTOR, shardId, nodeId });
}

/** Build a key for storing HNSW graph connections at a specific layer */
export function indexConnectionKey(
  shardId: ShardId,
  nodeId: NodeId,
  layer: number
): string {
  return buildKey({ prefix: PREFIXES.INDEX, shardId, nodeId, layer });
}

/** Build a key for storing vector metadata */
export function metadataKey(shardId: ShardId, nodeId: NodeId): string {
  return buildKey({ prefix: PREFIXES.METADATA, shardId, nodeId });
}

/** Build a key for storing BM25 term frequencies */
export function bm25Key(shardId: ShardId, nodeId: NodeId): string {
  return buildKey({ prefix: PREFIXES.BM25, shardId, nodeId });
}

/** Build a key for global configuration entries */
export function configKey(key: string): string {
  return toHex(`${PREFIXES.CONFIG}:global:${key}`);
}

/** Build a key for shard statistics */
export function statsKey(shardId: ShardId, stat: string): string {
  return toHex(`${PREFIXES.STATS}:${shardId}:${stat}`);
}

/**
 * Encode a float32 vector to a hex string for KV storage.
 */
export function encodeVector(vector: Float32Array): string {
  return Buffer.from(vector.buffer).toString("hex");
}

/**
 * Decode a hex string back to a float32 vector.
 */
export function decodeVector(hex: string, dimensions: number): Float32Array {
  const buffer = Buffer.from(hex, "hex");
  return new Float32Array(buffer.buffer, buffer.byteOffset, dimensions);
}

/**
 * Encode connection list to a storable string format.
 */
export function encodeConnections(connections: string[]): string {
  return toHex(JSON.stringify(connections));
}

/**
 * Decode connection list from stored format.
 */
export function decodeConnections(hex: string): string[] {
  return JSON.parse(fromHex(hex));
}

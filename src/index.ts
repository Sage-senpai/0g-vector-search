/**
 * 0G Vector Search — Unified Vector Search on 0G Storage
 *
 * A decentralized HNSW vector index built on 0G's sharded KV layer.
 * Designed as a native extension of @0glabs/0g-ts-sdk.
 *
 * @example Quick Start
 * ```ts
 * import { VectorStore } from "0g-vector-search";
 *
 * const store = new VectorStore({ dimensions: 768 });
 * await store.initialize();
 *
 * // Insert a vector
 * await store.upsert("doc_1", embedding, { source: "arxiv" }, "paper text...");
 *
 * // Search
 * const results = await store.search(queryEmbedding, { topK: 10 });
 * ```
 *
 * @example With 0G Network
 * ```ts
 * const store = new VectorStore({
 *   dimensions: 768,
 *   zeroG: {
 *     endpoint: "http://3.101.147.150:6789",
 *     streamId: "your-stream-id",
 *     privateKey: "0x...",
 *     flowContract: "0x...",
 *     kvNodeCount: 1,
 *   },
 * });
 * ```
 */

// Primary API
export { VectorStore } from "./storage/VectorStore";

// Core components (advanced usage)
export { HNSWIndex } from "./core/hnsw";
export { ShardRouter } from "./core/shard";
export {
  cosineDistance,
  euclideanDistance,
  dotProductDistance,
  normalizeVector,
  getDistanceFunction,
} from "./core/distance";

// Search
export { BM25Index } from "./search/bm25";
export { HybridSearchEngine } from "./search/hybrid";

// Storage adapters
export { LocalKVStore, ZeroGKVAdapter, GraphPersistence } from "./storage/kv-adapter";
export type { KVStore } from "./storage/kv-adapter";

// Security
export {
  PoRAVerifier,
  DataAvailabilityGuard,
  AlignmentVerifier,
  hashVectorChunk,
  verifyChunkHash,
} from "./security/verification";

// Types
export type {
  Vector,
  NodeId,
  ShardId,
  HNSWConfig,
  HNSWNode,
  VectorMetadata,
  VectorRecord,
  SearchResult,
  SearchOptions,
  ZeroGStorageConfig,
  KVKeyStructure,
  VerificationResult,
  ShardMapping,
  BM25Entry,
  IndexStats,
} from "./types";

export { DistanceMetric } from "./types";

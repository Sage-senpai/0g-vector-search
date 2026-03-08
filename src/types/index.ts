/** Core type definitions for 0G Vector Search */

/** A floating-point vector embedding */
export type Vector = Float32Array;

/** Unique identifier for a vector node in the HNSW graph */
export type NodeId = string;

/** 0G shard identifier derived from consistent hashing */
export type ShardId = string;

/** Supported distance metrics */
export enum DistanceMetric {
  Cosine = "cosine",
  Euclidean = "euclidean",
  DotProduct = "dot_product",
}

/** Configuration for the HNSW index */
export interface HNSWConfig {
  /** Max number of connections per node per layer (default: 16) */
  M: number;
  /** Size of dynamic candidate list during construction (default: 200) */
  efConstruction: number;
  /** Size of dynamic candidate list during search (default: 50) */
  efSearch: number;
  /** Distance metric to use */
  metric: DistanceMetric;
  /** Dimensionality of vectors */
  dimensions: number;
  /** Normalization factor for layer assignment: 1/ln(M) */
  mL: number;
  /** Number of shards for distributed storage */
  numShards: number;
}

/** A node in the HNSW graph */
export interface HNSWNode {
  id: NodeId;
  vector: Vector;
  /** Connections per layer: layer -> list of neighbor NodeIds */
  connections: Map<number, NodeId[]>;
  /** Maximum layer this node exists on */
  maxLayer: number;
}

/** Metadata attached to a vector entry */
export interface VectorMetadata {
  [key: string]: string | number | boolean | null;
}

/** A vector record combining the embedding with metadata */
export interface VectorRecord {
  id: NodeId;
  vector: Vector;
  metadata: VectorMetadata;
  /** Optional text content for BM25 keyword search */
  content?: string;
  /** Timestamp of last update */
  updatedAt: number;
}

/** Result from a vector search query */
export interface SearchResult {
  id: NodeId;
  score: number;
  metadata: VectorMetadata;
  content?: string;
}

/** Options for a search query */
export interface SearchOptions {
  /** Number of results to return */
  topK: number;
  /** Override efSearch for this query */
  efSearch?: number;
  /** Metadata filter predicate */
  filter?: (metadata: VectorMetadata) => boolean;
  /** Enable hybrid BM25 + semantic search */
  hybrid?: {
    enabled: boolean;
    /** Weight for semantic score (0-1), BM25 gets 1-weight */
    semanticWeight: number;
    /** Text query for BM25 matching */
    query: string;
  };
}

/** Configuration for 0G Storage integration */
export interface ZeroGStorageConfig {
  /** 0G network endpoint URL */
  endpoint: string;
  /** Stream ID for the vector index data */
  streamId: string;
  /** Private key for signing transactions */
  privateKey: string;
  /** Flow contract address */
  flowContract: string;
  /** Number of KV nodes to connect to */
  kvNodeCount: number;
}

/** Hex-encoded key structure for KV layer storage */
export interface KVKeyStructure {
  /** Prefix: "vec:" for vector data, "idx:" for index data, "meta:" for metadata */
  prefix: string;
  /** Shard identifier */
  shardId: ShardId;
  /** Node identifier within the shard */
  nodeId: NodeId;
  /** Layer number for HNSW graph links */
  layer?: number;
}

/** Security verification result */
export interface VerificationResult {
  valid: boolean;
  proofHash?: string;
  timestamp: number;
  errors: string[];
}

/** Shard mapping entry for consistent hashing */
export interface ShardMapping {
  shardId: ShardId;
  rangeStart: number;
  rangeEnd: number;
  nodeCount: number;
}

/** BM25 index entry for keyword search */
export interface BM25Entry {
  docId: NodeId;
  terms: Map<string, number>;
  docLength: number;
}

/** Statistics for the vector index */
export interface IndexStats {
  totalVectors: number;
  dimensions: number;
  shardDistribution: Map<ShardId, number>;
  maxLayer: number;
  avgConnections: number;
}

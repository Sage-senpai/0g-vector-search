import { NodeId, ShardId, Vector, VectorMetadata, HNSWConfig } from "../types";
import {
  vectorDataKey,
  indexConnectionKey,
  metadataKey,
  bm25Key,
  configKey,
  encodeVector,
  decodeVector,
  encodeConnections,
  decodeConnections,
  toHex,
  fromHex,
} from "../utils/keys";

/**
 * Abstract interface for KV storage operations.
 * This allows swapping between 0G's live KV layer and a local in-memory
 * implementation for development/testing with the onebox framework.
 */
export interface KVStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  batchSet(entries: Array<{ key: string; value: string }>): Promise<void>;
}

/**
 * 0G KV Layer Adapter
 *
 * Bridges the HNSW index persistence layer with 0G Storage's KV system.
 * Uses KvClient for reads and Batcher for batched writes to minimize
 * on-chain transaction costs (DA gas optimization).
 *
 * Key encoding: All keys are hex-encoded per 0G KV spec.
 * Value encoding: Vectors as hex(float32 buffer), connections/metadata as hex(JSON).
 */
export class ZeroGKVAdapter implements KVStore {
  private kvClientUrl: string;
  private streamId: string;
  private evmRpc: string;
  private flowContract: string;
  private privateKey: string;

  // SDK instances are lazily initialized to avoid import issues
  // when running in test/local mode
  private kvClient: any;
  private batcherFactory: (() => any) | null = null;

  constructor(config: {
    kvClientUrl: string;
    streamId: string;
    evmRpc: string;
    flowContract: string;
    privateKey: string;
  }) {
    this.kvClientUrl = config.kvClientUrl;
    this.streamId = config.streamId;
    this.evmRpc = config.evmRpc;
    this.flowContract = config.flowContract;
    this.privateKey = config.privateKey;
  }

  /**
   * Initialize the 0G SDK clients.
   * Called lazily on first read/write operation.
   */
  async initialize(): Promise<void> {
    try {
      // Dynamic imports to avoid hard dependency — allows local dev without 0G SDK
      const sdk: any = await import("@0glabs/0g-ts-sdk");
      const { ethers }: any = await import("ethers");

      this.kvClient = new sdk.KvClient(this.kvClientUrl);

      const provider = new ethers.JsonRpcProvider(this.evmRpc);
      const signer = new ethers.Wallet(this.privateKey, provider);
      const indexer = new sdk.Indexer(this.kvClientUrl);
      const [nodes] = await indexer.selectNodes(1);

      this.batcherFactory = () => {
        return new sdk.Batcher(1, nodes, this.flowContract, this.evmRpc);
      };
    } catch {
      console.warn(
        "0G SDK not available — falling back to local mode. Install @0glabs/0g-ts-sdk for network access."
      );
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.kvClient) return null;

    try {
      const { ethers }: any = await import("ethers");
      const keyBytes = Uint8Array.from(Buffer.from(key, "hex"));
      const value = await this.kvClient.getValue(
        this.streamId,
        ethers.encodeBase64(keyBytes)
      );
      return value ?? null;
    } catch {
      return null;
    }
  }

  async set(key: string, value: string): Promise<void> {
    await this.batchSet([{ key, value }]);
  }

  async delete(key: string): Promise<void> {
    // 0G KV doesn't have native delete — write empty value as tombstone
    await this.set(key, toHex("__deleted__"));
  }

  async batchSet(
    entries: Array<{ key: string; value: string }>
  ): Promise<void> {
    if (!this.batcherFactory) return;

    const batcher = this.batcherFactory();

    for (const { key, value } of entries) {
      const keyBytes = Uint8Array.from(Buffer.from(key, "hex"));
      const valueBytes = Uint8Array.from(Buffer.from(value, "hex"));
      batcher.streamDataBuilder.set(this.streamId, keyBytes, valueBytes);
    }

    const [tx, err] = await batcher.exec();
    if (err) {
      throw new Error(`0G KV batch write failed: ${err}`);
    }
  }
}

/**
 * In-Memory KV Store for local development and testing.
 * Compatible with 0G onebox framework for Phase 4 verification.
 */
export class LocalKVStore implements KVStore {
  private store: Map<string, string>;

  constructor() {
    this.store = new Map();
  }

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async batchSet(
    entries: Array<{ key: string; value: string }>
  ): Promise<void> {
    for (const { key, value } of entries) {
      this.store.set(key, value);
    }
  }

  /** Get the total number of stored keys (for debugging) */
  size(): number {
    return this.store.size;
  }

  /** Clear all stored data */
  clear(): void {
    this.store.clear();
  }
}

/**
 * Persistence manager that serializes/deserializes HNSW graph state
 * to/from the KV store.
 */
export class GraphPersistence {
  private kv: KVStore;
  private dimensions: number;

  constructor(kv: KVStore, dimensions: number) {
    this.kv = kv;
    this.dimensions = dimensions;
  }

  /** Persist a single vector's raw data to the KV layer */
  async saveVector(
    shardId: ShardId,
    nodeId: NodeId,
    vector: Vector
  ): Promise<void> {
    const key = vectorDataKey(shardId, nodeId);
    const value = encodeVector(vector);
    await this.kv.set(key, value);
  }

  /** Load a vector's raw data from the KV layer */
  async loadVector(
    shardId: ShardId,
    nodeId: NodeId
  ): Promise<Vector | null> {
    const key = vectorDataKey(shardId, nodeId);
    const value = await this.kv.get(key);
    if (!value) return null;
    return decodeVector(value, this.dimensions);
  }

  /** Persist HNSW connections for a node at a specific layer */
  async saveConnections(
    shardId: ShardId,
    nodeId: NodeId,
    layer: number,
    connections: string[]
  ): Promise<void> {
    const key = indexConnectionKey(shardId, nodeId, layer);
    const value = encodeConnections(connections);
    await this.kv.set(key, value);
  }

  /** Load HNSW connections for a node at a specific layer */
  async loadConnections(
    shardId: ShardId,
    nodeId: NodeId,
    layer: number
  ): Promise<string[] | null> {
    const key = indexConnectionKey(shardId, nodeId, layer);
    const value = await this.kv.get(key);
    if (!value) return null;
    return decodeConnections(value);
  }

  /** Persist metadata for a vector */
  async saveMetadata(
    shardId: ShardId,
    nodeId: NodeId,
    metadata: VectorMetadata
  ): Promise<void> {
    const key = metadataKey(shardId, nodeId);
    const value = toHex(JSON.stringify(metadata));
    await this.kv.set(key, value);
  }

  /** Load metadata for a vector */
  async loadMetadata(
    shardId: ShardId,
    nodeId: NodeId
  ): Promise<VectorMetadata | null> {
    const key = metadataKey(shardId, nodeId);
    const value = await this.kv.get(key);
    if (!value) return null;
    return JSON.parse(fromHex(value));
  }

  /** Save global config (entry point, max level) */
  async saveConfig(
    entryPoint: NodeId | null,
    maxLevel: number,
    config: HNSWConfig
  ): Promise<void> {
    const data = { entryPoint, maxLevel, config };
    await this.kv.set(configKey("index_state"), toHex(JSON.stringify(data)));
  }

  /** Load global config */
  async loadConfig(): Promise<{
    entryPoint: NodeId | null;
    maxLevel: number;
    config: HNSWConfig;
  } | null> {
    const value = await this.kv.get(configKey("index_state"));
    if (!value) return null;
    return JSON.parse(fromHex(value));
  }
}

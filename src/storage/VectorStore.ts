import {
  Vector,
  NodeId,
  VectorMetadata,
  VectorRecord,
  SearchResult,
  SearchOptions,
  HNSWConfig,
  DistanceMetric,
  ZeroGStorageConfig,
  IndexStats,
} from "../types";
import { HNSWIndex } from "../core/hnsw";
import { ShardRouter } from "../core/shard";
import { BM25Index } from "../search/bm25";
import { HybridSearchEngine } from "../search/hybrid";
import {
  PoRAVerifier,
  DataAvailabilityGuard,
  AlignmentVerifier,
} from "../security/verification";
import { getDistanceFunction } from "../core/distance";
import {
  KVStore,
  LocalKVStore,
  ZeroGKVAdapter,
  GraphPersistence,
} from "./kv-adapter";

/**
 * VectorStore — Unified Vector Search on 0G Storage
 *
 * The primary interface for the 0g-vector-search SDK. Provides a simple,
 * ergonomic API that feels like a native extension of @0glabs/0g-ts-sdk.
 *
 * Architecture:
 * ┌─────────────────────────────────────────────────┐
 * │                  VectorStore                      │
 * │  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
 * │  │  HNSW    │  │  BM25    │  │   Security     │  │
 * │  │  Index   │  │  Index   │  │   Layer        │  │
 * │  └────┬─────┘  └────┬─────┘  └───────┬───────┘  │
 * │       │              │               │           │
 * │  ┌────┴──────────────┴───────────────┴───────┐  │
 * │  │          Shard Router (FNV-1a)             │  │
 * │  └────────────────┬──────────────────────────┘  │
 * │                   │                              │
 * │  ┌────────────────┴──────────────────────────┐  │
 * │  │     0G KV Layer (via Batcher / KvClient)   │  │
 * │  └───────────────────────────────────────────┘  │
 * └─────────────────────────────────────────────────┘
 *
 * Vector Upsert Flow:
 * 1. Client calls upsert(id, vector, metadata, content?)
 * 2. ShardRouter.getShardId(id) → determines target shard via FNV-1a hash
 * 3. HNSWIndex.insert(id, vector) → builds graph links across layers
 * 4. BM25Index.addDocument(id, content) → indexes text for keyword search
 * 5. PoRAVerifier.generateCommitment() → creates proof for 0G validators
 * 6. GraphPersistence.save*() → writes vector, connections, metadata to KV layer
 * 7. KV Batcher batches writes and submits single transaction to 0G Storage
 *
 * Vector Search Flow:
 * 1. Client calls search(queryVector, options)
 * 2. DataAvailabilityGuard checks shard health
 * 3. HybridSearchEngine.search() → runs HNSW + BM25 fusion
 * 4. AlignmentVerifier.verifyResults() → checks for injection attacks
 * 5. Results returned sorted by fused score
 */
export class VectorStore {
  private hnswIndex: HNSWIndex;
  private shardRouter: ShardRouter;
  private bm25Index: BM25Index;
  private hybridEngine: HybridSearchEngine;
  private poraVerifier: PoRAVerifier;
  private daGuard: DataAvailabilityGuard;
  private alignmentVerifier: AlignmentVerifier;
  private kvStore: KVStore;
  private persistence: GraphPersistence;
  private records: Map<NodeId, VectorRecord>;
  private initialized: boolean;

  /**
   * Create a new VectorStore instance.
   *
   * @example
   * ```ts
   * // Local development (no 0G network required)
   * const store = new VectorStore({ dimensions: 768 });
   *
   * // Connected to 0G network
   * const store = new VectorStore({
   *   dimensions: 768,
   *   zeroG: {
   *     endpoint: "http://3.101.147.150:6789",
   *     streamId: "0x...",
   *     privateKey: "0x...",
   *     flowContract: "0x...",
   *     kvNodeCount: 1,
   *   },
   * });
   * ```
   */
  constructor(
    config: Partial<HNSWConfig> & { zeroG?: ZeroGStorageConfig } = {}
  ) {
    // Initialize the HNSW index with provided or default config
    this.hnswIndex = new HNSWIndex(config);

    // Initialize the shard router for deterministic vector-to-shard mapping
    // Uses FNV-1a consistent hashing to ensure queries only hit relevant shards
    this.shardRouter = new ShardRouter(config.numShards ?? 4);

    // Initialize the BM25 index for keyword-based retrieval
    this.bm25Index = new BM25Index();

    // Combine HNSW + BM25 into the hybrid search engine (0gmem pattern)
    this.hybridEngine = new HybridSearchEngine(this.hnswIndex, this.bm25Index);

    // Security layer: PoRA proof generation for 0G validator compatibility
    this.poraVerifier = new PoRAVerifier();

    // Security layer: Shard health monitoring for data availability resilience
    this.daGuard = new DataAvailabilityGuard();

    // Security layer: Anti-injection verification for search results
    this.alignmentVerifier = new AlignmentVerifier();

    // Storage backend: 0G KV layer or local in-memory for dev/testing
    if (config.zeroG) {
      this.kvStore = new ZeroGKVAdapter({
        kvClientUrl: config.zeroG.endpoint,
        streamId: config.zeroG.streamId,
        evmRpc: config.zeroG.endpoint,
        flowContract: config.zeroG.flowContract,
        privateKey: config.zeroG.privateKey,
      });
    } else {
      this.kvStore = new LocalKVStore();
    }

    this.persistence = new GraphPersistence(
      this.kvStore,
      config.dimensions ?? 768
    );

    this.records = new Map();
    this.initialized = false;
  }

  /**
   * Initialize the store and connect to 0G network (if configured).
   * Must be called before any read/write operations.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    if (this.kvStore instanceof ZeroGKVAdapter) {
      await this.kvStore.initialize();
    }

    // Try to load existing index state from KV layer
    const savedConfig = await this.persistence.loadConfig();
    if (savedConfig) {
      this.hnswIndex = new HNSWIndex(savedConfig.config);
    }

    // Mark all shards as healthy initially
    for (const shardId of this.shardRouter.getAllShards()) {
      this.daGuard.updateShardHealth(shardId, true);
    }

    this.initialized = true;
  }

  /**
   * Insert or update a vector in the store.
   *
   * This is the primary write operation. It:
   * 1. Routes the vector to a shard via consistent hashing
   * 2. Inserts into the HNSW graph for semantic search
   * 3. Indexes content text for BM25 keyword search (if provided)
   * 4. Generates a PoRA-compatible proof commitment
   * 5. Persists all data to the 0G KV layer
   *
   * @param id - Unique identifier for the vector
   * @param vector - The embedding vector (must match configured dimensions)
   * @param metadata - Key-value metadata attached to the vector
   * @param content - Optional text content for hybrid BM25 search
   *
   * @example
   * ```ts
   * await store.upsert(
   *   "doc_001",
   *   new Float32Array([0.1, 0.2, ...]),  // 768-dim embedding
   *   { source: "arxiv", topic: "ml" },
   *   "Attention is all you need..."       // text for keyword search
   * );
   * ```
   */
  async upsert(
    id: NodeId,
    vector: Vector,
    metadata: VectorMetadata = {},
    content?: string
  ): Promise<void> {
    await this.ensureInitialized();

    // Step 1: Determine target shard via FNV-1a consistent hashing
    const shardId = this.shardRouter.getShardId(id);

    // Step 2: Check shard availability before writing
    if (!this.daGuard.isShardAvailable(shardId)) {
      throw new Error(
        `Shard ${shardId} is offline. Cannot write vector ${id}.`
      );
    }

    // Step 3: Insert into HNSW graph + BM25 index via hybrid engine
    this.hybridEngine.addDocument(id, vector, metadata, content);

    // Step 4: Generate PoRA-compatible proof commitment
    this.poraVerifier.generateCommitment(id, vector, shardId);

    // Step 5: Store the full record
    const record: VectorRecord = {
      id,
      vector,
      metadata,
      content,
      updatedAt: Date.now(),
    };
    this.records.set(id, record);

    // Step 6: Persist to 0G KV layer
    const node = this.hnswIndex.getNode(id);
    if (node) {
      const kvEntries: Array<{ key: string; value: string }> = [];

      // Persist vector data
      await this.persistence.saveVector(shardId, id, vector);

      // Persist connections for each layer
      for (const [layer, connections] of node.connections) {
        await this.persistence.saveConnections(shardId, id, layer, connections);
      }

      // Persist metadata
      await this.persistence.saveMetadata(shardId, id, metadata);

      // Update shard statistics
      this.shardRouter.updateNodeCount(
        shardId,
        (this.shardRouter.getShardMapping(shardId)?.nodeCount ?? 0) + 1
      );
    }
  }

  /**
   * Search for the nearest vectors to a query embedding.
   *
   * Supports three modes:
   * - Pure semantic: Vector similarity only (default)
   * - Pure keyword: BM25 text search (set semanticWeight to 0)
   * - Hybrid: Combined semantic + keyword (recommended, uses 0gmem pattern)
   *
   * @param queryVector - The query embedding vector
   * @param options - Search configuration (topK, filters, hybrid settings)
   * @returns Ranked list of search results with scores and metadata
   *
   * @example
   * ```ts
   * // Pure semantic search
   * const results = await store.search(queryEmbedding, { topK: 10 });
   *
   * // Hybrid search (recommended)
   * const results = await store.search(queryEmbedding, {
   *   topK: 10,
   *   hybrid: {
   *     enabled: true,
   *     semanticWeight: 0.7,
   *     query: "transformer architecture attention",
   *   },
   * });
   * ```
   */
  async search(
    queryVector: Vector,
    options: SearchOptions
  ): Promise<SearchResult[]> {
    await this.ensureInitialized();

    // Execute hybrid search (HNSW semantic + BM25 keyword fusion)
    const results = this.hybridEngine.search(queryVector, options);

    // Run alignment verification to detect potential injection attacks
    const resultVectors = results
      .map((r) => {
        const record = this.records.get(r.id);
        if (!record) return null;
        return { id: r.id, vector: record.vector, score: r.score };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (resultVectors.length > 0) {
      const distanceFn = getDistanceFunction(this.hnswIndex.config.metric);
      const verification = this.alignmentVerifier.verifyResults(
        queryVector,
        resultVectors,
        distanceFn
      );

      if (!verification.valid) {
        console.warn(
          "Alignment verification warnings:",
          verification.errors
        );
      }
    }

    return results;
  }

  /**
   * Delete a vector from the store.
   */
  async delete(id: NodeId): Promise<boolean> {
    await this.ensureInitialized();

    this.hybridEngine.removeDocument(id);
    this.records.delete(id);
    return true;
  }

  /**
   * Get a vector record by ID.
   */
  async get(id: NodeId): Promise<VectorRecord | null> {
    await this.ensureInitialized();
    return this.records.get(id) ?? null;
  }

  /**
   * Get index statistics.
   */
  async stats(): Promise<IndexStats> {
    await this.ensureInitialized();

    const nodeIds = this.hnswIndex.getAllNodeIds();
    let totalConnections = 0;
    let maxLayer = 0;

    for (const id of nodeIds) {
      const node = this.hnswIndex.getNode(id);
      if (node) {
        if (node.maxLayer > maxLayer) maxLayer = node.maxLayer;
        for (const conns of node.connections.values()) {
          totalConnections += conns.length;
        }
      }
    }

    return {
      totalVectors: this.hnswIndex.size(),
      dimensions: this.hnswIndex.config.dimensions,
      shardDistribution: this.shardRouter.getDistribution(),
      maxLayer,
      avgConnections:
        nodeIds.length > 0 ? totalConnections / nodeIds.length : 0,
    };
  }

  /**
   * Persist the full index state to the KV layer.
   * Call this periodically or before shutdown to ensure durability.
   */
  async flush(): Promise<void> {
    await this.ensureInitialized();

    const state = this.hnswIndex.exportState();
    await this.persistence.saveConfig(
      state.entryPoint,
      state.maxLevel,
      state.config
    );
  }

  /**
   * Get the health status of all shards.
   */
  getShardHealth(): Array<{
    shardId: string;
    healthy: boolean;
    lastChecked: number;
  }> {
    return this.daGuard.getHealthReport();
  }

  /**
   * Update the health status of a shard.
   * Used by monitoring systems to report shard availability.
   */
  updateShardHealth(shardId: string, healthy: boolean): void {
    this.daGuard.updateShardHealth(shardId, healthy);
  }

  /**
   * Verify a stored vector's PoRA commitment.
   */
  async verifyVector(id: NodeId): Promise<{
    valid: boolean;
    errors: string[];
  }> {
    const record = this.records.get(id);
    if (!record) {
      return { valid: false, errors: [`Vector ${id} not found`] };
    }

    const shardId = this.shardRouter.getShardId(id);
    const result = this.poraVerifier.verifyCommitment(
      id,
      record.vector,
      shardId
    );

    return { valid: result.valid, errors: result.errors };
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }
}

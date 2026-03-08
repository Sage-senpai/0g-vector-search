import {
  Vector,
  NodeId,
  HNSWConfig,
  HNSWNode,
  DistanceMetric,
  SearchResult,
  VectorMetadata,
} from "../types";
import { getDistanceFunction } from "./distance";

/**
 * Priority queue entry for HNSW search candidates.
 */
interface Candidate {
  id: NodeId;
  distance: number;
}

/**
 * Hierarchical Navigable Small World (HNSW) Graph Index
 *
 * Implements the HNSW algorithm for approximate nearest neighbor search
 * with O(log N) query complexity. Designed to be persisted on 0G's KV layer.
 *
 * The graph consists of multiple layers:
 * - Layer 0 (base): Contains ALL nodes with up to M*2 connections each
 * - Layer L > 0: Contains a subset of nodes with up to M connections each
 * - Higher layers have exponentially fewer nodes (controlled by mL = 1/ln(M))
 *
 * Node assignment to layers is probabilistic:
 *   level = floor(-ln(uniform_random) * mL)
 */
export class HNSWIndex {
  readonly config: HNSWConfig;
  private nodes: Map<NodeId, HNSWNode>;
  private metadata: Map<NodeId, VectorMetadata>;
  private entryPoint: NodeId | null;
  private maxLevel: number;
  private readonly distanceFn: (a: Vector, b: Vector) => number;

  constructor(config?: Partial<HNSWConfig>) {
    this.config = {
      M: config?.M ?? 16,
      efConstruction: config?.efConstruction ?? 200,
      efSearch: config?.efSearch ?? 50,
      metric: config?.metric ?? DistanceMetric.Cosine,
      dimensions: config?.dimensions ?? 768,
      mL: config?.mL ?? 1 / Math.log(config?.M ?? 16),
      numShards: config?.numShards ?? 4,
    };

    this.nodes = new Map();
    this.metadata = new Map();
    this.entryPoint = null;
    this.maxLevel = -1;
    this.distanceFn = getDistanceFunction(this.config.metric);
  }

  /**
   * Assign a random layer level to a new node.
   * Uses the formula: floor(-ln(uniform_random) * mL)
   */
  private randomLevel(): number {
    return Math.floor(-Math.log(Math.random()) * this.config.mL);
  }

  /**
   * Get the maximum number of connections for a given layer.
   * Layer 0 allows M*2 connections; higher layers allow M.
   */
  private maxConnections(layer: number): number {
    return layer === 0 ? this.config.M * 2 : this.config.M;
  }

  /**
   * Select the best neighbors from candidates using the simple heuristic.
   * Keeps the closest M neighbors by distance.
   */
  private selectNeighbors(
    candidates: Candidate[],
    maxCount: number
  ): Candidate[] {
    return candidates
      .sort((a, b) => a.distance - b.distance)
      .slice(0, maxCount);
  }

  /**
   * Search a single layer for the closest neighbors to a query vector.
   * This is the core greedy search used in both insertion and querying.
   *
   * @param query - The query vector
   * @param entryPoints - Starting nodes for the search
   * @param ef - Size of the dynamic candidate list
   * @param layer - The layer to search on
   * @returns Sorted list of candidates (closest first)
   */
  private searchLayer(
    query: Vector,
    entryPoints: Candidate[],
    ef: number,
    layer: number
  ): Candidate[] {
    const visited = new Set<NodeId>();
    const candidates: Candidate[] = [...entryPoints];
    const results: Candidate[] = [...entryPoints];

    for (const ep of entryPoints) {
      visited.add(ep.id);
    }

    while (candidates.length > 0) {
      // Get nearest unprocessed candidate
      candidates.sort((a, b) => a.distance - b.distance);
      const current = candidates.shift()!;

      // Get the farthest result
      results.sort((a, b) => a.distance - b.distance);
      const farthestResult = results[results.length - 1];

      // If nearest candidate is farther than farthest result, stop
      if (current.distance > farthestResult.distance) break;

      // Explore neighbors of current node
      const node = this.nodes.get(current.id);
      if (!node) continue;

      const connections = node.connections.get(layer) ?? [];

      for (const neighborId of connections) {
        if (visited.has(neighborId)) continue;
        visited.add(neighborId);

        const neighborNode = this.nodes.get(neighborId);
        if (!neighborNode) continue;

        const distance = this.distanceFn(query, neighborNode.vector);
        const farthest = results[results.length - 1];

        if (results.length < ef || distance < farthest.distance) {
          candidates.push({ id: neighborId, distance });
          results.push({ id: neighborId, distance });

          // Keep results bounded to ef
          if (results.length > ef) {
            results.sort((a, b) => a.distance - b.distance);
            results.pop();
          }
        }
      }
    }

    return results.sort((a, b) => a.distance - b.distance);
  }

  /**
   * Insert a vector into the HNSW index.
   *
   * Algorithm:
   * 1. Assign a random level L to the new node
   * 2. If L > maxLevel, traverse from entry point down to L+1 using greedy search (ef=1)
   * 3. From layer min(L, maxLevel) down to 0, search with efConstruction
   *    and connect the new node to the closest neighbors
   * 4. If L > maxLevel, update entry point
   */
  insert(id: NodeId, vector: Vector, meta?: VectorMetadata): void {
    if (vector.length !== this.config.dimensions) {
      throw new Error(
        `Vector dimension mismatch: expected ${this.config.dimensions}, got ${vector.length}`
      );
    }

    const level = this.randomLevel();

    const newNode: HNSWNode = {
      id,
      vector,
      connections: new Map(),
      maxLayer: level,
    };

    // Initialize empty connection lists for all layers
    for (let l = 0; l <= level; l++) {
      newNode.connections.set(l, []);
    }

    if (meta) {
      this.metadata.set(id, meta);
    }

    // First node insertion
    if (this.entryPoint === null) {
      this.nodes.set(id, newNode);
      this.entryPoint = id;
      this.maxLevel = level;
      return;
    }

    // Add the node to the map early so it's accessible during pruning
    this.nodes.set(id, newNode);

    const entryNode = this.nodes.get(this.entryPoint)!;
    let currentBest: Candidate = {
      id: this.entryPoint,
      distance: this.distanceFn(vector, entryNode.vector),
    };

    // Phase 1: Greedy traverse from top layer down to level+1 (ef=1)
    for (let l = this.maxLevel; l > level; l--) {
      const results = this.searchLayer(vector, [currentBest], 1, l);
      currentBest = results[0];
    }

    // Phase 2: Insert at each layer from min(level, maxLevel) down to 0
    for (let l = Math.min(level, this.maxLevel); l >= 0; l--) {
      const results = this.searchLayer(
        vector,
        [currentBest],
        this.config.efConstruction,
        l
      );

      const maxConn = this.maxConnections(l);
      const neighbors = this.selectNeighbors(results, maxConn);

      // Connect new node to neighbors
      newNode.connections.set(
        l,
        neighbors.map((n) => n.id)
      );

      // Connect neighbors back to new node (bidirectional)
      for (const neighbor of neighbors) {
        const neighborNode = this.nodes.get(neighbor.id);
        if (!neighborNode) continue;

        const existingConns = neighborNode.connections.get(l) ?? [];
        existingConns.push(id);

        // Prune if over max connections
        if (existingConns.length > maxConn) {
          const candidatesForPrune = existingConns.map((connId) => ({
            id: connId,
            distance: this.distanceFn(
              neighborNode.vector,
              this.nodes.get(connId)!.vector
            ),
          }));
          const pruned = this.selectNeighbors(candidatesForPrune, maxConn);
          neighborNode.connections.set(
            l,
            pruned.map((p) => p.id)
          );
        } else {
          neighborNode.connections.set(l, existingConns);
        }
      }

      currentBest = results[0];
    }

    // Update entry point if new node has higher level
    if (level > this.maxLevel) {
      this.entryPoint = id;
      this.maxLevel = level;
    }
  }

  /**
   * Search the index for the K nearest neighbors of a query vector.
   *
   * Algorithm:
   * 1. Start at entry point, greedily traverse from top layer down to layer 1 (ef=1)
   * 2. At layer 0, search with efSearch to get candidates
   * 3. Return top-K from the candidates
   */
  search(
    query: Vector,
    topK: number,
    efSearch?: number,
    filter?: (meta: VectorMetadata) => boolean
  ): SearchResult[] {
    if (this.entryPoint === null) return [];

    const ef = efSearch ?? this.config.efSearch;

    const entryNode = this.nodes.get(this.entryPoint)!;
    let currentBest: Candidate = {
      id: this.entryPoint,
      distance: this.distanceFn(query, entryNode.vector),
    };

    // Greedy traverse from top layer down to layer 1
    for (let l = this.maxLevel; l > 0; l--) {
      const results = this.searchLayer(query, [currentBest], 1, l);
      currentBest = results[0];
    }

    // Search layer 0 with full efSearch
    const candidates = this.searchLayer(query, [currentBest], ef, 0);

    // Apply filter and return top-K
    let results = candidates.map((c) => ({
      id: c.id,
      score: 1 - c.distance, // Convert distance to similarity score
      metadata: this.metadata.get(c.id) ?? {},
    }));

    if (filter) {
      results = results.filter((r) => filter(r.metadata));
    }

    return results.slice(0, topK);
  }

  /**
   * Delete a node from the index.
   * Removes the node and all connections to it from neighbors.
   */
  delete(id: NodeId): boolean {
    const node = this.nodes.get(id);
    if (!node) return false;

    // Remove connections from all neighbors
    for (let l = 0; l <= node.maxLayer; l++) {
      const connections = node.connections.get(l) ?? [];
      for (const neighborId of connections) {
        const neighbor = this.nodes.get(neighborId);
        if (!neighbor) continue;
        const neighborConns = neighbor.connections.get(l) ?? [];
        neighbor.connections.set(
          l,
          neighborConns.filter((c) => c !== id)
        );
      }
    }

    this.nodes.delete(id);
    this.metadata.delete(id);

    // Update entry point if deleted
    if (this.entryPoint === id) {
      if (this.nodes.size === 0) {
        this.entryPoint = null;
        this.maxLevel = -1;
      } else {
        // Find node with highest layer as new entry
        let bestId: NodeId | null = null;
        let bestLayer = -1;
        for (const [nid, n] of this.nodes) {
          if (n.maxLayer > bestLayer) {
            bestLayer = n.maxLayer;
            bestId = nid;
          }
        }
        this.entryPoint = bestId;
        this.maxLevel = bestLayer;
      }
    }

    return true;
  }

  /**
   * Get the total number of vectors in the index.
   */
  size(): number {
    return this.nodes.size;
  }

  /**
   * Get a node by ID.
   */
  getNode(id: NodeId): HNSWNode | undefined {
    return this.nodes.get(id);
  }

  /**
   * Get all node IDs.
   */
  getAllNodeIds(): NodeId[] {
    return Array.from(this.nodes.keys());
  }

  /**
   * Export graph state for persistence.
   * Returns serializable representation of all nodes and connections.
   */
  exportState(): {
    nodes: Array<{
      id: NodeId;
      vector: number[];
      connections: Record<number, NodeId[]>;
      maxLayer: number;
    }>;
    entryPoint: NodeId | null;
    maxLevel: number;
    config: HNSWConfig;
    metadata: Record<NodeId, VectorMetadata>;
  } {
    const nodeArray = Array.from(this.nodes.values()).map((node) => ({
      id: node.id,
      vector: Array.from(node.vector),
      connections: Object.fromEntries(node.connections),
      maxLayer: node.maxLayer,
    }));

    const metaRecord: Record<NodeId, VectorMetadata> = {};
    for (const [id, meta] of this.metadata) {
      metaRecord[id] = meta;
    }

    return {
      nodes: nodeArray,
      entryPoint: this.entryPoint,
      maxLevel: this.maxLevel,
      config: this.config,
      metadata: metaRecord,
    };
  }

  /**
   * Import graph state from a persistence layer.
   */
  importState(state: {
    nodes: Array<{
      id: NodeId;
      vector: number[];
      connections: Record<number, NodeId[]>;
      maxLayer: number;
    }>;
    entryPoint: NodeId | null;
    maxLevel: number;
    metadata?: Record<NodeId, VectorMetadata>;
  }): void {
    this.nodes.clear();
    this.metadata.clear();

    for (const raw of state.nodes) {
      const connections = new Map<number, NodeId[]>();
      for (const [layer, conns] of Object.entries(raw.connections)) {
        connections.set(Number(layer), conns);
      }

      this.nodes.set(raw.id, {
        id: raw.id,
        vector: new Float32Array(raw.vector),
        connections,
        maxLayer: raw.maxLayer,
      });
    }

    if (state.metadata) {
      for (const [id, meta] of Object.entries(state.metadata)) {
        this.metadata.set(id, meta);
      }
    }

    this.entryPoint = state.entryPoint;
    this.maxLevel = state.maxLevel;
  }
}

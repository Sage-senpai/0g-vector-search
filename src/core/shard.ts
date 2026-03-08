import { NodeId, ShardId, ShardMapping } from "../types";

/**
 * Deterministic Shard Router
 *
 * Maps high-dimensional vector IDs to 0G shard_ids using consistent hashing.
 * This ensures an agent only queries the relevant shard nodes during search,
 * minimizing cross-shard communication and DA gas costs.
 *
 * Key structure: The hash ring is divided into equal segments per shard.
 * A vector's NodeId is hashed (FNV-1a) to determine its position on the ring.
 */
export class ShardRouter {
  private readonly numShards: number;
  private readonly shardMappings: ShardMapping[];

  constructor(numShards: number) {
    this.numShards = numShards;
    this.shardMappings = this.buildRing();
  }

  /**
   * Build the consistent hash ring with equal segments per shard.
   */
  private buildRing(): ShardMapping[] {
    const mappings: ShardMapping[] = [];
    const segmentSize = Math.floor(0xffffffff / this.numShards);

    for (let i = 0; i < this.numShards; i++) {
      mappings.push({
        shardId: `shard_${i.toString(16).padStart(4, "0")}`,
        rangeStart: i * segmentSize,
        rangeEnd: i === this.numShards - 1 ? 0xffffffff : (i + 1) * segmentSize - 1,
        nodeCount: 0,
      });
    }

    return mappings;
  }

  /**
   * FNV-1a hash for deterministic shard assignment.
   * Fast, well-distributed, and deterministic across platforms.
   */
  private fnv1a(input: string): number {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = (hash * 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  /**
   * Determine which shard a given NodeId belongs to.
   */
  getShardId(nodeId: NodeId): ShardId {
    const hash = this.fnv1a(nodeId);
    const segmentSize = Math.floor(0xffffffff / this.numShards);
    const index = Math.min(Math.floor(hash / segmentSize), this.numShards - 1);
    return this.shardMappings[index].shardId;
  }

  /**
   * Get all shard IDs in the ring.
   */
  getAllShards(): ShardId[] {
    return this.shardMappings.map((m) => m.shardId);
  }

  /**
   * Get the shard mapping for a specific shard.
   */
  getShardMapping(shardId: ShardId): ShardMapping | undefined {
    return this.shardMappings.find((m) => m.shardId === shardId);
  }

  /**
   * Update the node count for a shard (for statistics tracking).
   */
  updateNodeCount(shardId: ShardId, count: number): void {
    const mapping = this.shardMappings.find((m) => m.shardId === shardId);
    if (mapping) {
      mapping.nodeCount = count;
    }
  }

  /**
   * Get shard distribution statistics.
   */
  getDistribution(): Map<ShardId, number> {
    const dist = new Map<ShardId, number>();
    for (const mapping of this.shardMappings) {
      dist.set(mapping.shardId, mapping.nodeCount);
    }
    return dist;
  }
}

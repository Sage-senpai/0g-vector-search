import { describe, it, expect } from "vitest";
import { ShardRouter } from "../src/core/shard";

describe("ShardRouter", () => {
  it("should deterministically map node IDs to shards", () => {
    const router = new ShardRouter(4);
    const shard1 = router.getShardId("node_abc");
    const shard2 = router.getShardId("node_abc");
    expect(shard1).toBe(shard2);
  });

  it("should distribute across all shards", () => {
    const router = new ShardRouter(4);
    const shards = new Set<string>();

    for (let i = 0; i < 1000; i++) {
      shards.add(router.getShardId(`node_${i}`));
    }

    expect(shards.size).toBe(4);
  });

  it("should return all shard IDs", () => {
    const router = new ShardRouter(8);
    const shards = router.getAllShards();
    expect(shards).toHaveLength(8);
    expect(shards[0]).toMatch(/^shard_/);
  });

  it("should track node counts per shard", () => {
    const router = new ShardRouter(4);
    router.updateNodeCount("shard_0000", 42);

    const dist = router.getDistribution();
    expect(dist.get("shard_0000")).toBe(42);
  });
});

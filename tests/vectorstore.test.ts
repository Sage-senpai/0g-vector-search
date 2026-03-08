import { describe, it, expect, beforeEach } from "vitest";
import { VectorStore } from "../src/storage/VectorStore";

function randomVector(dim: number): Float32Array {
  const v = new Float32Array(dim);
  for (let i = 0; i < dim; i++) v[i] = Math.random() * 2 - 1;
  return v;
}

describe("VectorStore", () => {
  let store: VectorStore;
  const DIM = 64;

  beforeEach(async () => {
    store = new VectorStore({ dimensions: DIM, numShards: 4 });
    await store.initialize();
  });

  it("should upsert and search vectors", async () => {
    const target = randomVector(DIM);
    await store.upsert("target", target, { type: "test" });

    for (let i = 0; i < 30; i++) {
      await store.upsert(`v_${i}`, randomVector(DIM), { idx: i });
    }

    const results = await store.search(target, { topK: 5 });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].id).toBe("target");
  });

  it("should support hybrid search", async () => {
    await store.upsert(
      "doc1",
      randomVector(DIM),
      { source: "arxiv" },
      "attention is all you need transformer architecture"
    );
    await store.upsert(
      "doc2",
      randomVector(DIM),
      { source: "blog" },
      "cooking recipes for beginners"
    );
    await store.upsert(
      "doc3",
      randomVector(DIM),
      { source: "arxiv" },
      "neural network transformer model training"
    );

    const results = await store.search(randomVector(DIM), {
      topK: 3,
      hybrid: {
        enabled: true,
        semanticWeight: 0.3,
        query: "transformer architecture",
      },
    });

    expect(results.length).toBeGreaterThan(0);
    // doc1 and doc3 should rank higher due to BM25 match
    const topIds = results.map((r) => r.id);
    expect(topIds).toContain("doc1");
  });

  it("should delete vectors", async () => {
    await store.upsert("temp", randomVector(DIM));
    const record = await store.get("temp");
    expect(record).not.toBeNull();

    await store.delete("temp");
    const deleted = await store.get("temp");
    expect(deleted).toBeNull();
  });

  it("should return index statistics", async () => {
    for (let i = 0; i < 10; i++) {
      await store.upsert(`s_${i}`, randomVector(DIM), { idx: i });
    }

    const stats = await store.stats();
    expect(stats.totalVectors).toBe(10);
    expect(stats.dimensions).toBe(DIM);
  });

  it("should verify vector PoRA commitments", async () => {
    await store.upsert("verified", randomVector(DIM));
    const result = await store.verifyVector("verified");
    expect(result.valid).toBe(true);
  });

  it("should report shard health", () => {
    const health = store.getShardHealth();
    expect(health.length).toBe(4);
    for (const shard of health) {
      expect(shard.healthy).toBe(true);
    }
  });
});

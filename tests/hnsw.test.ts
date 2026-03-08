import { describe, it, expect, beforeEach } from "vitest";
import { HNSWIndex } from "../src/core/hnsw";
import { DistanceMetric } from "../src/types";

function randomVector(dim: number): Float32Array {
  const v = new Float32Array(dim);
  for (let i = 0; i < dim; i++) v[i] = Math.random() * 2 - 1;
  return v;
}

describe("HNSWIndex", () => {
  let index: HNSWIndex;

  beforeEach(() => {
    index = new HNSWIndex({
      dimensions: 32,
      M: 8,
      efConstruction: 100,
      efSearch: 30,
      metric: DistanceMetric.Cosine,
    });
  });

  it("should insert and search vectors", () => {
    const target = randomVector(32);
    index.insert("target", target);

    for (let i = 0; i < 50; i++) {
      index.insert(`node_${i}`, randomVector(32));
    }

    const results = index.search(target, 5);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].id).toBe("target");
    expect(results[0].score).toBeCloseTo(1, 1);
  });

  it("should handle single vector insertion", () => {
    const v = randomVector(32);
    index.insert("only", v);

    const results = index.search(v, 1);
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("only");
  });

  it("should delete vectors", () => {
    index.insert("a", randomVector(32));
    index.insert("b", randomVector(32));
    expect(index.size()).toBe(2);

    index.delete("a");
    expect(index.size()).toBe(1);
    expect(index.getNode("a")).toBeUndefined();
  });

  it("should reject vectors with wrong dimensions", () => {
    expect(() => {
      index.insert("bad", new Float32Array(64));
    }).toThrow("dimension mismatch");
  });

  it("should export and import state", () => {
    for (let i = 0; i < 20; i++) {
      index.insert(`n_${i}`, randomVector(32), { idx: i });
    }

    const state = index.exportState();
    const newIndex = new HNSWIndex({ dimensions: 32 });
    newIndex.importState(state);

    expect(newIndex.size()).toBe(20);

    const query = randomVector(32);
    const originalResults = index.search(query, 5);
    const importedResults = newIndex.search(query, 5);
    expect(importedResults[0].id).toBe(originalResults[0].id);
  });

  it("should filter results by metadata", () => {
    for (let i = 0; i < 30; i++) {
      index.insert(`n_${i}`, randomVector(32), { even: i % 2 === 0 });
    }

    const query = randomVector(32);
    const filtered = index.search(query, 10, undefined, (meta) => meta.even === true);

    for (const result of filtered) {
      expect(result.metadata.even).toBe(true);
    }
  });

  it("should return empty results for empty index", () => {
    const results = index.search(randomVector(32), 5);
    expect(results).toHaveLength(0);
  });
});

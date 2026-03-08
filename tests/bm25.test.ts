import { describe, it, expect, beforeEach } from "vitest";
import { BM25Index } from "../src/search/bm25";

describe("BM25Index", () => {
  let index: BM25Index;

  beforeEach(() => {
    index = new BM25Index();
  });

  it("should rank documents by keyword relevance", () => {
    index.addDocument("d1", "the quick brown fox jumps over the lazy dog");
    index.addDocument("d2", "machine learning and artificial intelligence");
    index.addDocument("d3", "the fox ran quickly through the forest");

    const results = index.search("quick fox", 3);
    expect(results.length).toBeGreaterThan(0);
    // d1 and d3 should rank higher (contain "fox")
    expect(["d1", "d3"]).toContain(results[0].id);
  });

  it("should handle empty queries", () => {
    index.addDocument("d1", "hello world");
    const results = index.search("", 5);
    expect(results).toHaveLength(0);
  });

  it("should remove documents", () => {
    index.addDocument("d1", "hello world");
    expect(index.size()).toBe(1);

    index.removeDocument("d1");
    expect(index.size()).toBe(0);
  });

  it("should export and import state", () => {
    index.addDocument("d1", "distributed vector search systems");
    index.addDocument("d2", "zero gravity storage protocol");

    const state = index.exportState();
    const newIndex = new BM25Index();
    newIndex.importState(state);

    const results = newIndex.search("vector search", 2);
    expect(results[0].id).toBe("d1");
  });
});

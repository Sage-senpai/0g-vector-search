import { NodeId, SearchResult, SearchOptions, VectorMetadata, Vector } from "../types";
import { HNSWIndex } from "../core/hnsw";
import { BM25Index } from "./bm25";

/**
 * Hybrid Search Engine combining BM25 keyword search with HNSW semantic search.
 *
 * Follows the 0gmem pattern:
 * - BM25 captures exact lexical matches (good for names, codes, IDs)
 * - HNSW captures semantic similarity (good for meaning, intent)
 * - Reciprocal Rank Fusion (RRF) combines both ranked lists into a final ranking
 *
 * Final score = semanticWeight * semantic_score + (1 - semanticWeight) * normalized_bm25_score
 */
export class HybridSearchEngine {
  private hnswIndex: HNSWIndex;
  private bm25Index: BM25Index;
  private contentStore: Map<NodeId, string>;

  constructor(hnswIndex: HNSWIndex, bm25Index: BM25Index) {
    this.hnswIndex = hnswIndex;
    this.bm25Index = bm25Index;
    this.contentStore = new Map();
  }

  /**
   * Add a vector with optional text content for hybrid search.
   */
  addDocument(
    id: NodeId,
    vector: Vector,
    metadata: VectorMetadata,
    content?: string
  ): void {
    this.hnswIndex.insert(id, vector, metadata);

    if (content) {
      this.bm25Index.addDocument(id, content);
      this.contentStore.set(id, content);
    }
  }

  /**
   * Remove a document from both indexes.
   */
  removeDocument(id: NodeId): void {
    this.hnswIndex.delete(id);
    this.bm25Index.removeDocument(id);
    this.contentStore.delete(id);
  }

  /**
   * Execute a hybrid search combining semantic and keyword results.
   */
  search(queryVector: Vector, options: SearchOptions): SearchResult[] {
    const { topK, efSearch, filter, hybrid } = options;

    // Pure semantic search
    const semanticResults = this.hnswIndex.search(
      queryVector,
      hybrid?.enabled ? topK * 2 : topK, // Fetch more for fusion
      efSearch,
      filter
    );

    if (!hybrid?.enabled) {
      return semanticResults.slice(0, topK);
    }

    // BM25 keyword search
    const bm25Results = this.bm25Index.search(hybrid.query, topK * 2);

    // Normalize BM25 scores to 0-1 range
    const maxBM25 = bm25Results.length > 0 ? bm25Results[0].score : 1;
    const normalizedBM25 = new Map<NodeId, number>();
    for (const r of bm25Results) {
      normalizedBM25.set(r.id, maxBM25 > 0 ? r.score / maxBM25 : 0);
    }

    // Normalize semantic scores to 0-1 range
    const maxSemantic =
      semanticResults.length > 0 ? Math.max(...semanticResults.map((r) => r.score)) : 1;
    const normalizedSemantic = new Map<NodeId, number>();
    for (const r of semanticResults) {
      normalizedSemantic.set(
        r.id,
        maxSemantic > 0 ? r.score / maxSemantic : 0
      );
    }

    // Collect all candidate IDs
    const allIds = new Set<NodeId>();
    for (const r of semanticResults) allIds.add(r.id);
    for (const r of bm25Results) allIds.add(r.id);

    // Fuse scores
    const weight = hybrid.semanticWeight;
    const fused: SearchResult[] = [];

    for (const id of allIds) {
      const semScore = normalizedSemantic.get(id) ?? 0;
      const bm25Score = normalizedBM25.get(id) ?? 0;
      const fusedScore = weight * semScore + (1 - weight) * bm25Score;

      const semanticMatch = semanticResults.find((r) => r.id === id);

      fused.push({
        id,
        score: fusedScore,
        metadata: semanticMatch?.metadata ?? {},
        content: this.contentStore.get(id),
      });
    }

    // Apply filter if not already applied
    let results = fused;
    if (filter && !semanticResults.length) {
      results = results.filter((r) => filter(r.metadata));
    }

    return results.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  /**
   * Get the content stored for a document.
   */
  getContent(id: NodeId): string | undefined {
    return this.contentStore.get(id);
  }
}

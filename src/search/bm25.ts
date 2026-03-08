import { NodeId, BM25Entry } from "../types";

/**
 * BM25 (Best Matching 25) Index for keyword-based retrieval.
 *
 * Used in the hybrid search pipeline alongside semantic (vector) search.
 * The BM25 + Semantic combination follows the 0gmem pattern to maximize
 * retrieval accuracy by capturing both lexical and semantic relevance.
 *
 * BM25 formula:
 *   score(D, Q) = Σ IDF(qi) * (f(qi, D) * (k1 + 1)) / (f(qi, D) + k1 * (1 - b + b * |D| / avgdl))
 *
 * Where:
 *   - f(qi, D) = term frequency of qi in document D
 *   - |D| = document length
 *   - avgdl = average document length
 *   - k1 = term saturation parameter (default: 1.2)
 *   - b = length normalization parameter (default: 0.75)
 */
export class BM25Index {
  private documents: Map<NodeId, BM25Entry>;
  private invertedIndex: Map<string, Set<NodeId>>;
  private totalDocLength: number;
  private k1: number;
  private b: number;

  constructor(k1 = 1.2, b = 0.75) {
    this.documents = new Map();
    this.invertedIndex = new Map();
    this.totalDocLength = 0;
    this.k1 = k1;
    this.b = b;
  }

  /**
   * Tokenize and normalize text into terms.
   */
  private tokenize(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length > 1);
  }

  /**
   * Add a document to the BM25 index.
   */
  addDocument(docId: NodeId, content: string): void {
    const terms = this.tokenize(content);
    const termFreqs = new Map<string, number>();

    for (const term of terms) {
      termFreqs.set(term, (termFreqs.get(term) ?? 0) + 1);
    }

    const entry: BM25Entry = {
      docId,
      terms: termFreqs,
      docLength: terms.length,
    };

    // Remove old entry if updating
    if (this.documents.has(docId)) {
      this.removeDocument(docId);
    }

    this.documents.set(docId, entry);
    this.totalDocLength += terms.length;

    // Update inverted index
    for (const term of termFreqs.keys()) {
      if (!this.invertedIndex.has(term)) {
        this.invertedIndex.set(term, new Set());
      }
      this.invertedIndex.get(term)!.add(docId);
    }
  }

  /**
   * Remove a document from the BM25 index.
   */
  removeDocument(docId: NodeId): void {
    const entry = this.documents.get(docId);
    if (!entry) return;

    this.totalDocLength -= entry.docLength;

    for (const term of entry.terms.keys()) {
      const posting = this.invertedIndex.get(term);
      if (posting) {
        posting.delete(docId);
        if (posting.size === 0) {
          this.invertedIndex.delete(term);
        }
      }
    }

    this.documents.delete(docId);
  }

  /**
   * Compute IDF (Inverse Document Frequency) for a term.
   */
  private idf(term: string): number {
    const n = this.documents.size;
    const df = this.invertedIndex.get(term)?.size ?? 0;

    if (df === 0) return 0;

    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  /**
   * Search the BM25 index with a text query.
   * Returns documents ranked by BM25 score.
   */
  search(
    query: string,
    topK: number
  ): Array<{ id: NodeId; score: number }> {
    const queryTerms = this.tokenize(query);
    const scores = new Map<NodeId, number>();

    const avgdl =
      this.documents.size > 0
        ? this.totalDocLength / this.documents.size
        : 0;

    for (const term of queryTerms) {
      const idfScore = this.idf(term);
      const postings = this.invertedIndex.get(term);

      if (!postings) continue;

      for (const docId of postings) {
        const entry = this.documents.get(docId)!;
        const tf = entry.terms.get(term) ?? 0;

        const numerator = tf * (this.k1 + 1);
        const denominator =
          tf + this.k1 * (1 - this.b + this.b * (entry.docLength / avgdl));

        const score = idfScore * (numerator / denominator);
        scores.set(docId, (scores.get(docId) ?? 0) + score);
      }
    }

    return Array.from(scores.entries())
      .map(([id, score]) => ({ id, score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }

  /**
   * Get the number of indexed documents.
   */
  size(): number {
    return this.documents.size;
  }

  /**
   * Export state for persistence.
   */
  exportState(): {
    documents: Array<{
      docId: NodeId;
      terms: Record<string, number>;
      docLength: number;
    }>;
  } {
    const docs = Array.from(this.documents.values()).map((entry) => ({
      docId: entry.docId,
      terms: Object.fromEntries(entry.terms),
      docLength: entry.docLength,
    }));
    return { documents: docs };
  }

  /**
   * Import state from persistence.
   */
  importState(state: {
    documents: Array<{
      docId: NodeId;
      terms: Record<string, number>;
      docLength: number;
    }>;
  }): void {
    this.documents.clear();
    this.invertedIndex.clear();
    this.totalDocLength = 0;

    for (const doc of state.documents) {
      const termMap = new Map(Object.entries(doc.terms).map(([k, v]) => [k, v]));
      const entry: BM25Entry = {
        docId: doc.docId,
        terms: termMap,
        docLength: doc.docLength,
      };

      this.documents.set(doc.docId, entry);
      this.totalDocLength += doc.docLength;

      for (const term of termMap.keys()) {
        if (!this.invertedIndex.has(term)) {
          this.invertedIndex.set(term, new Set());
        }
        this.invertedIndex.get(term)!.add(doc.docId);
      }
    }
  }
}

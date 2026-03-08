# 0G Hall Proposal — ZeroG VectorSearch

> Paste this as your post on [hall.0g.ai](https://hall.0g.ai) under the **"Guild on 0G 2.0"** category.

---

## Project Overview and Objectives

**ZeroG VectorSearch** (`0g-vector-search`) is a unified vector search service that transforms 0G Storage from a data repository into a reasoning engine. It implements a decentralized Hierarchical Navigable Small World (HNSW) index directly on 0G's sharded KV layer, enabling O(log N) approximate nearest neighbor search for AI agents and applications.

### Problem
0G Storage provides robust KV and Log layers for data persistence, but lacks native semantic search capabilities. AI agents building on 0G must either:
- Use centralized vector databases (Pinecone, Weaviate) — defeating the decentralization purpose
- Build custom search from scratch — high engineering cost, no ecosystem reuse

### Solution
A drop-in TypeScript SDK that extends `@0glabs/0g-ts-sdk` with vector search:
```typescript
import { VectorStore } from "0g-vector-search";

const store = new VectorStore({ dimensions: 768, zeroG: { endpoint, streamId, privateKey, flowContract } });
await store.upsert("doc_1", embedding, { source: "arxiv" }, "paper text...");
const results = await store.search(queryEmbedding, { topK: 10 });
```

### Objectives
1. Provide the first decentralized vector search primitive on 0G
2. Enable AI agent memory and RAG pipelines natively on 0G Storage
3. Serve as a reference implementation for building search infrastructure on 0G's KV layer

---

## Technical Architecture and Implementation Plan

### Architecture

```
┌──────────────────────────────────────────────────┐
│                  VectorStore SDK                  │
│  ┌──────────┐  ┌──────────┐  ┌───────────────┐  │
│  │  HNSW    │  │  BM25    │  │   Security    │  │
│  │  Index   │  │  Index   │  │   Layer       │  │
│  └────┬─────┘  └────┬─────┘  └───────┬───────┘  │
│       │              │               │           │
│  ┌────┴──────────────┴───────────────┴────────┐  │
│  │         Shard Router (FNV-1a Hashing)       │  │
│  └────────────────┬───────────────────────────┘  │
│                   │                              │
│  ┌────────────────┴───────────────────────────┐  │
│  │    0G KV Layer (KvClient reads / Batcher    │  │
│  │    writes via @0glabs/0g-ts-sdk)            │  │
│  └─────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
```

### Core Components (Already Implemented)

| Component | Description | Status |
|---|---|---|
| **HNSW Index** | Multi-layer graph with O(log N) ANN search | Complete |
| **Shard Router** | FNV-1a consistent hashing for deterministic vector-to-shard mapping | Complete |
| **Hybrid Search** | BM25 keyword + HNSW semantic fusion (0gmem pattern) | Complete |
| **Security Layer** | PoRA verification, data availability guard, alignment verification | Complete |
| **KV Adapter** | 0G KvClient/Batcher integration with hex-encoded key structure | Complete |
| **VectorStore SDK** | Unified API with upsert/search/delete/verify | Complete |
| **Test Suite** | 21 tests across 4 suites (100% passing) | Complete |

### KV Key Structure

All HNSW graph state is persisted to 0G's KV layer:
- `vec:<shard>:<node>` — Raw vector data (Float32 buffer)
- `idx:<shard>:<node>:<layer>` — Graph connections per HNSW layer
- `meta:<shard>:<node>` — Vector metadata (JSON)
- `bm25:<shard>:<node>` — BM25 term frequencies for hybrid search
- `cfg:global:index_state` — Global index config (entry point, max level)

### Vector Upsert Flow
1. ShardRouter assigns shard via FNV-1a hash → minimizes cross-shard queries
2. HNSW graph inserts with bidirectional connections across layers
3. BM25 indexes text content for keyword retrieval
4. PoRA verifier generates proof commitment for 0G validators
5. Batcher batches all KV writes into a single 0G transaction

---

## How We Integrate with 0G Infrastructure

### Direct SDK Integration
- Uses `KvClient` for reads and `Batcher` for batched writes from `@0glabs/0g-ts-sdk`
- All vector data stored natively in 0G's KV layer — no external databases
- Hex-encoded keys follow 0G KV spec for full compatibility

### PoRA Compatibility
- Vector chunk hashes are generated using SHA-256 for Merkle proof verification
- Proof commitments ensure 0G validators can verify data availability via random access

### Data Availability
- Shard health monitoring with fallback routing when shards go offline
- HNSW traversal gracefully handles "data holes" without breaking the search graph

### Ecosystem Value
- Published as `0g-vector-search` npm package — any 0G developer gets vector search in one line
- Enables RAG pipelines, AI agent memory, semantic document retrieval on 0G
- Reference implementation for building search infrastructure on 0G Storage

---

## Team Background and Experience

[FILL IN YOUR DETAILS]

- **Lead Developer**: [Your name] — [Your background, relevant experience in Web3, distributed systems, AI/ML]
- **Technical Stack**: TypeScript, 0G SDK, HNSW algorithm, BM25 retrieval
- **Open Source**: The project is fully open-source with MIT license

---

## Funding Requirements and Milestones

### Milestone 1 — Core SDK (COMPLETED)
**Deliverables:** HNSW index, shard router, hybrid search, security layer, KV adapter, VectorStore API, 21-test suite
**Timeline:** Complete
**Funding:** $0 (self-funded)

### Milestone 2 — Testnet Validation
**Deliverables:**
- Deploy and verify on 0G testnet using onebox framework
- Performance benchmarks (insert throughput, search latency, recall@K)
- Integration tests against live 0G KV nodes
**Timeline:** 2-3 weeks
**Funding:** $2,000 (infrastructure costs, testing)

### Milestone 3 — Production Hardening
**Deliverables:**
- Distributed shard search with parallel query merging
- Optimistic concurrency control for concurrent KV writes
- Streaming insert API for large-batch indexing
- npm package publication with full API docs
**Timeline:** 4-6 weeks
**Funding:** $5,000 (development, documentation)

### Milestone 4 — Ecosystem Integration
**Deliverables:**
- Claude Skill for instant vector queries (`.0g-skills` template)
- Example applications: AI agent memory, document search, RAG pipeline
- 0G Storage starter kit integration
- Community tutorials and developer guides
**Timeline:** 3-4 weeks
**Funding:** $3,000 (community, content)

### Total Funding Request: $10,000

---

## Links

- **GitHub**: [your-repo-url]
- **npm**: `0g-vector-search` (pending publish)
- **Demo**: [link to demo when available]

# ZeroG VectorSearch — Progress Tracker

## Project: 0g-vector-search
**Contribution Name:** ZeroG VectorSearch
**Description:** Unified Vector Search service for 0G Storage — decentralized HNSW index on 0G's sharded KV layer

---

## Completed Milestones

### Phase 1 — Architecture & Core Engine
- [x] Project scaffolding (package.json, tsconfig, .gitignore)
- [x] Type system (`src/types/index.ts`) — Vector, NodeId, ShardId, HNSWConfig, VectorRecord, SearchOptions, etc.
- [x] Distance metrics (`src/core/distance.ts`) — Cosine, Euclidean, DotProduct with vector normalization
- [x] Deterministic shard router (`src/core/shard.ts`) — FNV-1a consistent hashing for vector-to-shard mapping
- [x] HNSW index (`src/core/hnsw.ts`) — Full insert/search/delete with multi-layer graph, export/import state
- [x] BM25 keyword index (`src/search/bm25.ts`) — Term frequency index with IDF scoring
- [x] Hybrid search engine (`src/search/hybrid.ts`) — BM25 + HNSW fusion with configurable semantic weight
- [x] Security layer (`src/security/verification.ts`) — PoRA verifier, data availability guard, alignment verifier
- [x] KV adapter (`src/storage/kv-adapter.ts`) — 0G KvClient/Batcher integration + LocalKVStore for dev
- [x] Hex-encoded key utilities (`src/utils/keys.ts`) — Key structure for 0G KV layer persistence
- [x] VectorStore (`src/storage/VectorStore.ts`) — Main SDK surface with full upsert/search/delete API
- [x] Public API barrel (`src/index.ts`) — Clean exports for SDK consumers
- [x] Test suite — 21 tests passing (hnsw, shard, bm25, vectorstore)

### Phase 2 — Path Selection
- Selected: **Native Library + Claude Skill** (recommended in iteration protocol)
- Architecture: In-process HNSW with 0G KV persistence via Batcher/KvClient

---

## Current Phase: Phase 3 — Implementation Complete (First Draft)

## Next Steps
- [ ] Phase 4: Local verification with 0G onebox framework
- [ ] Create Claude Skill following .0g-skills template
- [ ] Guild proposal technical milestones documentation
- [ ] Performance benchmarking (insert throughput, search latency, recall@K)
- [ ] Testnet deployment and verification

---

## File Structure
```
src/
  types/index.ts          — Core type definitions
  core/
    distance.ts           — Distance metric functions
    hnsw.ts               — HNSW graph index engine
    shard.ts              — Deterministic shard router
  search/
    bm25.ts               — BM25 keyword search index
    hybrid.ts             — Hybrid BM25 + semantic fusion
  security/
    verification.ts       — PoRA, DA guard, alignment verifier
  storage/
    kv-adapter.ts         — 0G KV layer adapter + local store
    VectorStore.ts        — Main SDK entry point
  index.ts                — Public API exports
tests/
  hnsw.test.ts            — HNSW index tests (7)
  shard.test.ts           — Shard router tests (4)
  bm25.test.ts            — BM25 index tests (4)
  vectorstore.test.ts     — VectorStore integration tests (6)
```

---

## Key Design Decisions
1. **FNV-1a hashing** for shard routing — fast, deterministic, good distribution
2. **Hex-encoded keys** for 0G KV compatibility: `<prefix>:<shard>:<node>[:<layer>]`
3. **Lazy SDK initialization** — VectorStore works locally without 0G SDK installed
4. **LocalKVStore** fallback for development/testing without 0G network
5. **Alignment verification** on search results to detect injection attacks
6. **PoRA-compatible commitments** for validator verification

---

## Upload Channels
- **0G Guild Program**: Submit via guild.0g.ai for the $8.88M grant
- **GitHub**: Publish as open-source under 0glabs org or personal repo
- **npm**: Publish as `0g-vector-search` package
- **0G Community**: Share in 0G Discord developer channels

## Testing Methods
- `npm test` — Run vitest test suite (21 tests)
- `npm run build` — TypeScript compilation check
- 0G onebox — Local KV database verification (Phase 4)
- Testnet deployment — End-to-end verification on 0G testnet

---

## Last Updated
Phase 3 complete — First draft of VectorStore.ts with all core modules implemented and tested.

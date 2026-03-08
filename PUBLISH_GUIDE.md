# ZeroG VectorSearch — Publishing & Submission Guide

---

## Part 1: Publish to npm

### Step 1 — Create npm Account
```bash
npm adduser
# Or sign up at https://www.npmjs.com/signup
```

### Step 2 — Verify package.json
Ensure these fields are set in `package.json`:
```json
{
  "name": "0g-vector-search",
  "version": "0.1.0",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "files": ["dist"],
  "repository": {
    "type": "git",
    "url": "https://github.com/YOUR_USERNAME/0g-vector-search"
  },
  "author": "YOUR_NAME",
  "license": "MIT"
}
```

### Step 3 — Build the Package
```bash
npm run build
```
This compiles TypeScript to `dist/` with type declarations.

### Step 4 — Test the Package Locally
```bash
npm pack --dry-run
# Verify only dist/ files are included
```

### Step 5 — Publish
```bash
npm login
npm publish --access public
```

### Step 6 — Verify
```bash
npm info 0g-vector-search
```
Your package will be live at `https://www.npmjs.com/package/0g-vector-search`

---

## Part 2: GitHub — Which Repos to Fork

### Primary: Create Your Own Repository
Since this is a **new project** (not a modification to existing 0G code), create a standalone repo:

```bash
# Create repo on GitHub first, then:
git remote add origin https://github.com/YOUR_USERNAME/0g-vector-search.git
git push -u origin master
```

### Fork These 0G Repos (for reference & potential upstream PRs):

| Repo | Why Fork | URL |
|---|---|---|
| **0glabs/0g-ts-sdk** | To submit a PR adding vector search as a native SDK feature | https://github.com/0glabs/0g-ts-sdk |
| **0glabs/0g-storage-kv** | Reference for KV layer internals, potential integration PR | https://github.com/0glabs/0g-storage-kv |
| **0glabs/0g-storage-ts-starter-kit** | Add a vector search example to the starter kit | https://github.com/0glabs/0g-storage-ts-starter-kit |

### How to Fork:
1. Go to `https://github.com/0glabs/0g-ts-sdk`
2. Click **"Fork"** button (top right)
3. Select your account as destination
4. Clone your fork:
   ```bash
   git clone https://github.com/YOUR_USERNAME/0g-ts-sdk.git
   cd 0g-ts-sdk
   git remote add upstream https://github.com/0glabs/0g-ts-sdk.git
   ```

### Potential PR to 0g-ts-sdk:
After publishing, you could submit a PR to add vector search as an optional extension:
- Add `VectorStore` export to the SDK
- Add example in their `examples/` folder
- Reference `0g-vector-search` as a peer dependency

---

## Part 3: Apply to 0G Guild Program

### Step 1 — Post on 0G Hall
1. Go to **https://hall.0g.ai**
2. Create an account / sign in
3. Create a new post under the **"Guild on 0G 2.0"** category
4. Use the content from `GUILD_PROPOSAL.md` in this repo — it covers all 5 required sections:
   - Project overview and objectives
   - Technical architecture and implementation plan
   - How you integrate with 0G infrastructure
   - Team background and experience
   - Funding requirements and milestones
5. Fill in YOUR personal/team details in the Team section
6. Post it and **copy the URL** of your post

### Step 2 — Submit Guild Application
1. Go to **https://guild.0gfoundation.ai/apply**
2. The application has **5 stages**:

#### Stage 1: Contact
| Field | What to Enter |
|---|---|
| Full Name | Your legal name |
| Email Address | Your email |
| Telegram ID | Your @telegram handle |
| 0G Hall Submission URL | The URL from Step 1 |
| Core team location | Select your region |
| How you heard about Guild | Select source |

#### Stage 2: Project Info
- **Project Name**: ZeroG VectorSearch
- **Description**: Unified vector search SDK for 0G Storage — decentralized HNSW index with hybrid BM25+semantic search on 0G's sharded KV layer
- **Category**: Infrastructure / Developer Tools
- **GitHub URL**: Your repo link
- **Demo/Live URL**: (add when available)

#### Stage 3: Team
- Team size, roles, relevant experience
- Link to your GitHub profile, LinkedIn, portfolio
- Prior Web3 / open-source contributions

#### Stage 4: Technical
- Architecture details (reference the GUILD_PROPOSAL.md)
- How you use 0G's KvClient, Batcher, storage KV layer
- Integration with 0G's PoRA mechanism
- Milestone breakdown with timelines

#### Stage 5: Review
- Review all fields and submit

---

## Part 4: Maximize Visibility

### Actions to Take:
1. **Star and watch** the 0glabs repos you forked
2. **Join 0G Discord** and share your project in the developer channel
3. **Tweet about it** tagging @0aboratory (0G's Twitter)
4. **Open issues** on 0g-ts-sdk suggesting vector search as a feature, referencing your implementation
5. **Write a tutorial** showing how to build RAG on 0G using your SDK
6. **Engage on 0G Hall** — reply to other proposals, build community rapport

### Key Links:
- 0G Foundation: https://www.0gfoundation.ai
- 0G Hall: https://hall.0g.ai
- Guild Application: https://guild.0gfoundation.ai/apply
- 0G Discord: (find via 0g.ai)
- 0G GitHub: https://github.com/0glabs
- 0G Foundation GitHub: https://github.com/0gfoundation

---

## Part 5: Testing Checklist Before Submission

- [x] `npm test` — 21 tests passing
- [x] `npm run build` — TypeScript compiles clean
- [ ] Local onebox verification (Phase 4)
- [ ] README has clear quick-start examples
- [ ] Package published to npm
- [ ] Repo pushed to GitHub with clean commit history
- [ ] 0G Hall post published
- [ ] Guild application submitted

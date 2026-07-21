# Nexus — Safe Codex Refactors

**Visual supervision for safe, reviewable Codex refactors.**

Nexus is a local Windows desktop workspace for developers who want Codex to make a focused refactor without losing control of scope, architecture, or review. It turns a repository into a dependency graph, makes architectural signals actionable, prepares a bounded refactor contract, and evaluates the proposal in an isolated Git worktree.

The core experience is **before → proposed → impact**:

1. **Before:** map TypeScript/JavaScript file dependencies and inspect cycles, hubs, broken relative imports, and cross-folder coupling.
2. **Proposed:** select a signal, create a bounded refactor contract, and use an isolated worktree for a Codex run or manual handoff.
3. **Impact:** inspect the diff—including untracked new modules—signal deltas, validation evidence, scope compliance, and a proposal-health verdict before manually merging.

Nexus never edits the primary checkout, automatically commits, or automatically merges a proposal.

## Guided demo

The included demo is the reliable evaluation path. It contains one intentional `audit.ts ↔ audit-store.ts` circular dependency and a typecheck plus registration smoke test.

1. Launch Nexus and choose **Guided sample**.
2. Select the highlighted audit cycle and choose the guided refactor action.
3. Nexus creates a contract that allows changes only to `src/shared/audit.ts`, `src/storage/audit-store.ts`, and a new `src/shared/audit-entry.ts` module.
4. Choose **Run with Codex** when a signed-in Codex CLI is available, or use **Copy handoff** to work manually.
5. Choose **Refresh proposal analysis** to see the changed-file diff, resolved cycle, validation freshness, contract scope, and health verdict.
6. Copy the merge command only after the proposal is marked **ready**. **Reset guided demo** restores the pristine baseline.

The worktree is separate from the guided sample’s primary checkout throughout this flow.

## Install and run on Windows

### Portable release (no rebuild)

[Download the latest portable Windows x64 build](https://github.com/Siddhant75/nexus-safe-codex-refactors/releases/latest), extract `Nexus-<version>-win-x64.zip`, then run `Nexus.exe`. The portable build bundles the guided demo assets, so judges can test the graph, contract, isolated proposal worktree, proof panel, and reset flow without installing Node.js or cloning this repository.

The direct Codex button is optional. If Codex CLI is not installed or signed in, Nexus keeps the manual handoff path available.

### Development setup

Requirements: Windows, Git, Node.js 22 or later, and npm. Codex CLI is optional unless you want to run Codex from within Nexus.

```powershell
npm.cmd install
npm.cmd run dev
```

Build a portable Windows x64 executable:

```powershell
npm.cmd run package:win
```

The artifact is written to `release/`.

## Codex and GPT-5.6

### How I collaborated with Codex

During OpenAI Build Week, I used Codex with GPT-5.6 to turn the initial graph-viewer concept into a supervised refactor workflow. It accelerated the key decisions that define Nexus:

- **Product:** focus on one developer decision - whether a proposed refactor is safe to merge - instead of an autonomous multi-agent system or generic graph visualizer.
- **Engineering:** keep repository analysis local in Electron, bound each refactor with an explicit contract and isolated Git worktree, and run Codex in `workspace-write` sandboxing without approval-bypass flags.
- **Quality:** add deterministic evidence around changed-file scope, architecture-signal deltas, validation freshness, and proposal health so a completed Codex process is not mistaken for proof.

GPT-5.6 was used through Codex while building, reviewing, debugging, and testing Nexus; it is **not** an API dependency of the installed app. For live refactors, Nexus supervises a locally authenticated Codex CLI selected by the developer, so the model available follows that CLI account's entitlement and configuration.

Its product workflow makes Codex execution observable and reviewable rather than treating an assistant response as proof.

At runtime, Nexus detects a locally authenticated standalone Codex CLI and launches `codex exec --json` inside the proposal worktree using **`workspace-write` sandboxing**. Nexus does not require an API key or a paid API integration. It does not use approval-bypass flags, automatic retries, automatic commits, or automatic merges.

The model used by a live Codex run is determined by the user’s Codex CLI entitlement and configuration; Nexus does not claim that every runtime execution uses a specific model. The app records normalized progress, capped diagnostics, validation results, changed files, and architecture-signal deltas before granting a health verdict.

## Proposal health and safety

A proposal is **ready** only when all applicable evidence is current for the exact worktree contents:

- Codex completed without a blocked, cancelled, or failed terminal result.
- The selected issue is resolved.
- No new circular dependency or unresolved relative import is introduced.
- Only the refactor contract’s allowed existing files and permitted new modules changed.
- The guided typecheck and smoke test passed against the current proposal fingerprint.

When the worktree changes after validation, Nexus retains the earlier results but marks them stale. The developer must explicitly rerun validation before the proposal can become ready again.

## Supported repositories

Nexus’s MVP graph parser supports `.ts`, `.tsx`, `.js`, and `.jsx` files with relative imports and exports. Opening another repository works without installing its dependencies for static graph exploration.

Direct Codex execution and project validation are intentionally more conservative: the repository must be a Git checkout with an initial commit, a writable Nexus worktree, and selected available validation commands. Module aliases, package-resolution graphs, multi-language parsing, and monorepo-specific semantics are outside the current MVP.

## Verify

```powershell
npm.cmd test
npx.cmd tsc --noEmit
npm.cmd run build
npm.cmd run package:win
```

## License

[MIT](LICENSE)

# Nexus — Build Week submission kit

This file is a rehearsal checklist, not a substitute for the final Devpost form. Edit the project description in your own voice before publishing it.

## Devpost fields

- **Project title:** Nexus — Safe Codex Refactors
- **Tagline:** Visual supervision for safe, reviewable Codex refactors.
- **Category:** Developer Tools
- **Repository:** public GitHub repository with the MIT license and this README
- **Testing path:** download the portable Windows x64 ZIP release, extract it, run `Nexus.exe`, and open the bundled Guided sample; no rebuild, package installation, or Codex CLI is required for the graph/review experience
- **Required Build Week evidence:** paste the `/feedback` Codex session ID
- **Video:** a YouTube URL viewable without authentication

Suggested editable description:

> Nexus gives developers a visual safety layer around Codex refactors. It detects file-level architecture risks, turns one selected issue into a bounded contract, runs Codex in an isolated worktree, and reports the exact diff, validation evidence, scope compliance, and graph impact before a developer manually merges. The guided audit-cycle demo shows a new pure formatter module breaking a circular dependency while the primary checkout remains untouched.

## 2:30–2:45 recording script

**0:00–0:15 — problem.** “Codex can make a refactor quickly, but developers still need to know what changed, whether it escaped scope, and whether the architecture became healthier. Nexus is the visual supervisor for that decision.”

**0:15–0:45 — before.** Open the Guided sample. Point to the Signal Explorer’s audit cycle and select its two files. Mention the TypeScript/JavaScript dependency graph and the exact affected paths.

**0:45–1:10 — bounded proposal.** Create the guided contract. Show its two existing files, the one permitted new module, the isolated Git worktree, and baseline typecheck/smoke-test evidence.

**1:10–1:35 — Codex.** Use **Run with Codex** if the CLI is available. Say: “Nexus invokes Codex in `workspace-write` sandboxing inside this isolated worktree. GPT-5.6/Codex was used to build and test Nexus; the active model for a live run follows this account’s Codex entitlement.” If the live run is unavailable, open the recorded completed proposal and say that the same supervised runner produced it.

**1:35–2:15 — impact and proof.** Show the new `audit-entry.ts` untracked-file preview, the two modified files, one resolved circular dependency, passing validation, current evidence, and the five proof checks.

**2:15–2:40 — decision.** Show the **ready** health verdict, manual merge command, and explain that Nexus never writes to the primary checkout or merges automatically.

Before upload, confirm the narration explicitly says both **Codex** and **GPT-5.6**, the finished video is under three minutes, and an incognito browser can open it.

## Final rehearsal

1. Run `npm.cmd test`, `npx.cmd tsc --noEmit`, and `npm.cmd run build`.
2. Launch the portable executable from outside the source tree.
3. Open the guided sample, prepare a worktree, inspect existing or new proposal evidence, and reset it.
4. Verify the primary guided-demo checkout is unchanged.
5. Rehearse the narration twice before recording.

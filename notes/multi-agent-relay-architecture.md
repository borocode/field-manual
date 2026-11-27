# Multi-Agent Relay Architecture: Cloud Architect, Local Compiler & Human Clipboard Loops

## Problem
Software engineering workflows powered by coding agents routinely break down in two opposite ways:
1. **Monolithic Single-Agent Tunnel Vision:** Keeping an entire multi-week project (architecture, C/Rust patching, dependency wiring, compilation, and runtime debugging) inside one long-running agent thread leads to context saturation, repeating dead hypotheses, and blind spots specific to that single model's biases.
2. **The "Hallucinated Pull Request" Anti-Pattern:** Cloud-only or isolated agents author syntactically convincing diffs and assert "tests pass" without running the native host compiler, failing immediately on borrow-checker lifetimes, missing Win32/AArch64 symbols, or ABI mismatches.

At the same time, letting multiple autonomous agents talk directly to each other without a human gate frequently turns into an expensive hallucination feedback loop where Agent A invents a fix and Agent B validates it without checking disk truth.

## Environment
* **Heterogeneous Agent Roster:**
  * **Cloud / Reasoning Architects:** High-level spec authors and external reviewers (e.g., **Grok**, cloud PR agents) drafting cross-file designs and spotting structural blind spots.
  * **Local Host Compilers & Runners:** Terminal-native agents with direct filesystem and compiler access (e.g., **Codex**, **Antigravity**, **Cursor**, **OpenClaw** / **Hermes**) executing `cargo`, `cmake`, `gcc`/`clang`, `pytest`, and hardware/emulator smoke tests.
* **Shared State Layer:** Local repository + authoritative handoff/manifest markdown files (`HANDOFF.md`, `BUILD_MANIFEST.md`).

## What Was Observed

### 1. The Compiler Verification Gap
Cloud LLMs do not execute code against host kernels or native compilers; correctness claims are probabilistic guesses. In compiled languages like Rust or C++20, cloud-authored patches routinely miss strict compiler invariants:

```text
# Illustrative diagnostic (ownership transfer / borrow-after-move):
error[E0382]: borrow of moved value: `client`
  --> src/daemon.rs:142:18
   |
138|     let response = client.post(endpoint).send().await?;
   |                    ------ `client` moved due to this call
...
142|     let retry = client.get(status_url).send().await?;
   |                 ^^^^^^ value borrowed here after move
```

### 2. Why "Copy-Paste Across Heterogeneous Agents" Outperforms Single-Model Grinding
In practice—especially on hard systems work like static binary recompilation, GPU/emulator graphics pipelines, and multi-service stacks—**manually relaying context between distinct model families (Grok ↔ Codex ↔ Antigravity ↔ Cursor)** repeatedly broke deadlocks that stalled any single agent:
* **Orthogonal Failure Modes:** When one model fixates on a local symptom (e.g., tweaking a shader flag), pasting the exact compiler trace and symptom summary into a fresh model from another family often catches the root architectural mismatch (e.g., wrong memory endianness or ABI boundary) on the first reply.
* **Zero Shared Context Rot:** Copy-pasting only the *curated symptom, diff, and exact error output* forces a clean context reset—leaving behind 100K tokens of stale failed attempts.
* **Human Operator as Relevance Filter:** Instead of unmoderated agent-to-agent chatter burning tokens on polite agreement, the human acts as a selective valve: discarding fluff, keeping only verified compiler output, and deciding which patch lands on disk.

## What Helped

### 1. The "Cloud Architect → Local Compiler" & Human Clipboard Relay Loop

```mermaid
sequenceDiagram
    autonumber
    participant H as Human Relay
    participant A as Architect (Grok)
    participant L as Local (Codex / AG / Cursor)
    participant D as Host Toolchain

    H->>A: Symptom + constraints
    A-->>H: Patch / hypothesis
    H->>L: Apply & test on disk
    L->>D: cargo / cmake / test
    D-->>L: Exact compiler error
    L-->>H: Terminal trace
    H->>A: Paste exact error
    A-->>H: Targeted fix
    H->>L: Apply & verify
    L->>D: Build + smoke test
    D-->>L: PASS + SHA-256
```

### 2. Practical Multi-Agent Role Split

| Role | Typical Tools / Models | Owns | Prohibited From |
| :--- | :--- | :--- | :--- |
| **Architect / Second Opinion** | Grok, high-reasoning cloud models | Cross-file design, root-cause hypotheses, adversarial code review | Claiming a build or test passed without host output |
| **Local Implementer & Verifier** | Codex, Antigravity, Cursor | Editing disk files, running `cargo`/`cmake`/`pytest`, capturing logs & hashes | Inventing runtime metrics or hiding compiler warnings |
| **Host Automation Runner** | Local CLI agents (OpenClaw / Hermes) | Service restarts, cron/daemon checks, log rotation, artifact manifests | Expanding scope or pushing destructive changes unasked |
| **Human Operator** | Clipboard + Git/Manifest review | Final merge gate, relaying crisp diagnostics across agents, stopping loops | Letting agents overwrite unverified baselines |

### 3. Core Operational Invariants
1. **Disk Truth Over Model Confidence:** Never treat a patch as working until a local agent runs the real compiler/binary and quotes exact stdout/stderr or SHA-256 hashes.
2. **Paste Artifacts, Not Transcripts:** When escalating from Agent A to Agent B, copy the minimal reproducible diff, exact error lines, and current `HANDOFF.md` baseline—never a 50-turn chat dump.
3. **Human Relay Valve:** Keep the human in the loop between independent agents so two models never spiral into mutually reinforced hallucinations.

## Limits
* **Manual Relay Overhead:** Copy-pasting diffs and traces between separate UIs/terminals adds human friction compared to a single automated IDE session—reserve cross-agent relay for non-trivial bugs, architectural pivots, or second-opinion reviews.
* **Conflicting Edits in Shared Worktrees:** Running two local agents (e.g., Codex and Cursor) concurrently on the same working tree without clear file ownership or separate branches causes silent overwrites; serialize edits or isolate with `git worktree`.
* **Toolchain Drift:** Local host compilers (`MSYS2`, `devkitA64`, `rustc`) must match CI or target runtime versions to avoid "works on my host, fails on target" surprises.

## Related Field Notes
* [Agentic Engineering: Managing Long-Running Binary Porting Projects](agent-handoff-and-artifact-gating.md) — Keeping `HANDOFF.md`, `BUILD_MANIFEST.md`, and artifact hashes synchronized across Grok, Codex, Antigravity, and Cursor.
* [Autonomous Agent Monetization: Consumer MCPs, Tempo/Paybox, x402 & L402 Tollbooths](agent-monetization-whop-mcp-vs-l402-tollbooths.md) — Tool surfaces, MCP bridges, and spend gates.

## Sources & Credit
* [Rust Compiler Diagnostics Guide](https://doc.rust-lang.org/error_codes/error-index.html) (`rustc --explain`).
* [Model Context Protocol (MCP) Specification](https://modelcontextprotocol.io/).
* [OpenClaw Project Architecture](https://github.com/openclaw).

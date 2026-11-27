# Agentic Engineering: Managing Long-Running Binary Porting Projects with Handoff & Manifest Files

## 1. The Problem
During a multi-month static binary recompilation and porting project (translating a legacy PowerPC racing binary into C/AArch64 and debugging its custom GX/Dolphin graphics and runtime pipelines across desktop emulators and physical hardware), work spanned dozens of sessions across **multiple distinct coding agents** (**Grok, Codex, Antigravity, and Cursor**) sharing the same project directory.

Even with frontier context windows and prompt caching, once the repo accumulated multi-megabyte patchsets (recompiler core patches up to ~18 MB, GX/CPU patches, runtime patches), dozens of ~75 MB staged binaries, and large runtime logs, three failure modes kept recurring:
1. **Ambiguous Binary Identity:** Both the emulator and target device UI displayed the embedded application metadata string (`v0.1.0`) rather than the staged filename. When multiple diagnostic candidates existed, neither the human operator nor the next agent session could tell from a screenshot which binary had actually been launched.
2. **Stale & Competing Handoff Files:** Older status files (`CURRENT_STATUS.md`, `STATUS.md`, dated `STATUS_YYYYMMDD.md` snapshots) lingered alongside `HANDOFF.md` and `CODEX_HANDOFF_*.md`. When a fresh agent session opened the workspace—or the operator pasted context from one agent into another—it risked acting on superseded baselines and re-testing week-old builds.
3. **Unbounded Runtime Logs & Unverified Rebuilds:** Early diagnostic builds wrote over **227 MB (`2,000,000+` lines)** to shared `runtime-startup.log` files, choking file readers and tempting agents to compile new speculative candidates before confirming the previously staged binary had even run.

## 2. Environment
* **Workflow:** Cross-agent relay collaboration between a human operator and multiple coding agents (**Grok** for high-level analysis/second opinions, **Codex**, **Antigravity**, and **Cursor** for local implementation, patching, and verification) in a shared workspace.
* **Build Artifacts:** Cross-compiled AArch64 binaries (~75 MB each) and multi-megabyte `.patch` / recompiler artifacts deployed to both a local emulator and physical target hardware over LAN/FTP.
* **Host OS:** Windows 11 with MSYS2 / `devkitA64` cross-compilation toolchain and CMake/CTest host regression tests.

## 3. What Was Observed
* **Context Bloat vs. Multi-Agent Freshness:** Single long-running threads routinely ballooned to hundreds of thousands of tokens per turn (exhausting rolling 5-hour subscription windows and degrading recall). Switching to shorter, targeted handoffs across **Codex, Antigravity, Cursor, and Grok** worked much better—*only* when every agent read from the same ground-truth manifest on disk.
* **Filename Collisions & File Locks:** Overwriting a single `app.bin` path during iterative experiments made it impossible to tie historical log segments to the exact compiler flags or `.patch` set that built them—especially when an open emulator process silently blocked overwriting the binary on Windows.
* **Host Test Drift:** Cached `CTest` metadata broke when build paths moved, whereas invoking compiled host test executables directly via a tiny deterministic runner script succeeded reliably.

## 4. What Helped

### 1. Maintain One Authoritative `HANDOFF.md` + `BUILD_MANIFEST.md` (and Archive Old Status Files)
Never let four different agents write four different status files (`STATUS.md`, `CURRENT_STATUS.md`, `CODEX_HANDOFF.md`) without a single source of truth. Keep **two canonical root documents** and archive older snapshots into `history/` (or add a banner pointing straight to `HANDOFF.md`):

* **`BUILD_MANIFEST.md`:** A table mapping every built candidate's **Label**, **Purpose / Patchset**, **Exact Staged Path**, and **SHA-256 hash**:
  ```markdown
  | Label | Purpose | Staged Path | SHA-256 |
  | :--- | :--- | :--- | :--- |
  | `visual-baseline-20261023` | Known-good visual baseline; do not overwrite | `build/baseline/app-baseline.bin` | `7D0FB4F5...` |
  | `vtxfast-prof-20261025` | Fast vertex decode + `PERF_PROFILE=1` timers | `build/vtxfast-prof/app-vtxfast-prof.bin` | `CD553ECE...` |
  ```
* **`HANDOFF.md`:** Records the **Current Verified Baseline** (with measured FPS/frame-time metrics), **Rejected Experiments** (so Grok, Codex, Antigravity, or Cursor never re-propose a disproven tweak), and the **Single Next Measurement Gate**.

### 2. Cross-Agent Handoff Discipline (Grok ↔ Codex ↔ Antigravity ↔ Cursor)
When handing off between agents in a long-running port:
1. **End Every Agent Turn With Disk State:** Require the finishing agent to update `HANDOFF.md` / `BUILD_MANIFEST.md` (or emit a copy-pasteable 10-line delta) with exact touched files, build hash, and exit code.
2. **Verify Before Building on Top:** The incoming agent must verify the current SHA-256 and `git status` / patch timestamp on disk before assuming the prior agent's summary is still true.
3. **Isolate Speculative Patchsets:** Store experimental recompiler/runtime diffs as named, dated patch artifacts rather than mutating the baseline in place.

### 3. Embed Distinct Build Markers in Metadata & Runtime Logs
Never rely on a generic `v0.1.0` title or filename alone to prove which binary is running:
1. Set a distinct visible title/version string in packaging metadata (e.g., `v0.1.0-rdiag`, `v0.1.0-vtxfast`) so launcher menus and window titles are unambiguous.
2. Print an explicit `build=<label>` line at startup in every runtime log and require agents to check that marker before attributing measurements to a candidate.
3. Verify both **file size and SHA-256** after packaging (exit code `0` does not guarantee an unlocked overwrite on Windows).

### 4. Cap Per-Launch Diagnostic Logs in Code
* Enforce a hard per-launch byte/line cap (e.g., **2 MiB per launch**) in the runtime logger, followed by a single `cap_reached` marker.
* Log high-frequency events (such as draw rejections) sparsely—e.g., the first 8 occurrences, powers of two, and every $16,384\text{th}$ frame.

### 5. Gate Next Builds on Measured Runtime Evidence & Rotate Threads Early
* Add an explicit gate in `HANDOFF.md`:
  > *"Do not compile or stage another optimization candidate until the currently staged build has been verified via its `build=` runtime marker in a settled test window."*
* Rotate or `/compact` threads once context grows past ~50K–100K tokens, seeding the fresh session (or a second-opinion agent like Grok) directly from `HANDOFF.md` and `BUILD_MANIFEST.md`.

## 5. Limits
* **Manual Discipline Required:** `HANDOFF.md` fails immediately if old status files (`CURRENT_STATUS.md`, `STATUS.md`) are left active in the repo root where a new agent will read them first.
* **Large Generated Trees Without Git:** When projects include massive generated C files or binary ISOs that cannot live comfortably in normal Git commits, restoring after a failed experiment requires explicit `src-<candidate>/` backups or named `.patch` snapshots verified by SHA-256.
* **Provider Quota Accounting Differs:** Local JSONL token counts (including cached prefixes) and provider subscription quota meters do not map 1:1; thread rotation plus model-tier splitting remains the safest defense against rate-limit lockouts.

## Related Field Notes
* [Multi-Agent Relay Architecture: Cloud Architect, Local Compiler & Human Clipboard Loops](multi-agent-relay-architecture.md) — Cross-agent copy-paste relays across Grok, Codex, Antigravity, and Cursor.
* [Autonomous Agent Monetization: Consumer MCPs, Tempo/Paybox, x402 & L402 Tollbooths](agent-monetization-whop-mcp-vs-l402-tollbooths.md) — Tool harnesses, MCPs, and agent spend gates.
* [Provenance & Postmortems: Defunct Tools & Protocols](defunct-protocols-and-homebrew-provenance.md) — Preserving build provenance across long-term console/binary lifecycles.

## 6. Sources & Credit
* [NIST FIPS 180-4 Secure Hash Standard](https://csrc.nist.gov/pubs/fips/180-4/upd1/final) (SHA-256).
* Synthesized from multi-agent static binary recompilation and hardware debugging sessions across Grok, Codex, Antigravity, and Cursor.

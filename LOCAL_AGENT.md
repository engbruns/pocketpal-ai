# Local Agent Android 0.1.0 (development candidate)

Based on PocketPal AI 1.25.1, MIT, upstream d6058acc32e9bcadb7f3549129e9304a7586c21a.
Independent application ID com.engbruns.localagent. Test signing only.

## Design
Use Codex/Claude Code's agent-harness principle: model -> structured tool call -> policy -> actual execution -> observation -> next decision. Reuse PocketPal AgentRunner, completion abstraction, Pal profiles and persisted chat outcomes. Do not bundle an IDE for every task. Minimal terminal and native tools cover simple operations; AutoPie and other installed environments should become external executors via documented interfaces. No AutoPie API assumed.

References: https://openai.com/index/unrolling-the-codex-agent-loop/ ; https://github.com/openai/codex ; https://code.claude.com/docs/en/how-claude-code-works

## Candidate
Agent drawer screen, separate local agent and web-search profiles, private text workspace, battery/storage/device tools, reviewed changes, backups, limited native terminal with fixed argv, optional old Termux bridge for shared workspace and reviewed Python. Internet search uses existing provider settings. Remote model execution of new device talents is blocked at chat dispatch; cloud orchestration and broader permission policy are future work. Do not treat the private workspace as shared Documents. No arbitrary shell, PTY, AutoPie integration or USB flashing yet. Native file writes are verified but not atomic. Cancelling HTTP cannot cancel a running external Python process.

## Roadmap
Next: SAF workspace selection and export, structured patch operations, proper tool timeline and policy tests, external app discovery and AutoPie interface investigation, Accessibility with explicit user permission, then hybrid cloud/local planning. ESP32 offline task remains acceptance test with preinstalled external toolchain; no built-in Arduino IDE required.

## Acceptance
Build/typecheck/tests in GitHub Actions; install alongside upstream; verify local inference and actual NPU backend; test battery, create/find/read/edit with backup, terminal, web-only search, and optional Termux. No on-device or full build verification has happened yet.


## 0.2.0 — developer iteration infrastructure
Keep existing model picker/import. Do not move or redownload the original GGUF; install APK upgrades in place (same test key and app ID, versionCode 164).
- Release APK includes a native Dev Center launcher and in-app entry. Manual ZIP import using a separately obtained SHA-256 from the trusted project release, matching native fingerprint and inner bundle digest. No remote execution endpoint, automatic updates or trust in model-provided hashes. This checks integrity, not independent publisher authenticity.
- JS-only updates can be produced by local-agent-bundle.yml; no native build for ordinary TS changes. The native fingerprint includes native files, specs, dependency lock and static assets. Any native/dependency/asset changes need a new APK. New native assets cannot be supplied by JS packages. Compatibility of app data migrations must still be reviewed.
- Restart after importing. A failed first mount rolls back on the next cold start; the separate native recovery launcher allows manual rollback even when JS is broken. Rollback returns to built-in bundle, not a database backup. Event logs contain tool count/name/status only, no arguments or prompts. Export manually.
- Metro remains available with prodDebug (development machine + Metro). This 0.2.0 release does not require Metro and does not switch to it. Stop active tasks before restart. Native compilation, bundle generation, actual import/rollback and device tests are pending.
- Do not expand this into a standalone updater platform. Acceptance: one JS-only prompt or UI change imported, tested and reverted without APK reinstall; then return to agent protocol and recovery work.


## 0.2.1 first UI iteration
Keep Pal branding and original picker. Chat-scoped agent and web modes, persisted separately from Pal; new chat inherits Pal defaults unless changed. Agent tools require a local model. Web requests show the exact query or URL for approval before dispatch, including when both modes are enabled. Existing provider consent/allowlist still apply. The mode bar wraps and is separated from voice/send controls. Agent screen uses theme background and collapsible tool sections, Dev Center moved to Settings. Max model tool steps configurable 3–20 (default 8); no change to native runtime. Russian UI for new screens; English native recovery activity unchanged. No new native dependencies. Advanced context compaction, detailed tool inspection and full localization across all languages remain future work.

## 0.2.1.1 — compact unified chat controls
Phone acceptance of 0.2.1 confirmed dynamic JS updates. Replace the two chat settings entry points with one modal containing independent agent/search/reasoning modes and expandable Pal/model selectors. Preserve upstream model selection, Pal default-model confirmation, vision controls, and the separate Pal editing screen. Icon-only quick controls use explicit primary/onPrimary colors when active, accessibility labels and selected states; composer groups wrap instead of overlapping. Runtime version 0.2.1.1; no native changes. Phone layout, selected-state behavior and regressions still need acceptance. Context compaction (0.2.2), configurable directory grants and bulk filesystem operations (planned 0.3.0) remain separate.

0.2.1.1 follow-up: provide a permanent Assistant voice entry in Settings, reusing the existing global TTSSetupSheet and showing the selected voice. VoiceChip behavior is unchanged. Fix React Native 0.87 incompatible absoluteFillObject usage in chat settings backdrop. Device acceptance pending.

- Tavily authentication: use the required Authorization Bearer header, not a JSON api_key field. Add provider connection test with a fixed public query, consent gate and HTTP status feedback; avoid repeat network calls after 401/403 within one agent task. Real API verification on phone pending.

## 0.2.1.2 — Tavily extraction and mode icon hotfix
Device testing confirmed Tavily search succeeds with the correct key but read_url falls back to unauthenticated Jina Reader and fails with 401. Implement Tavily's /extract with the existing key, basic depth, no images, and existing URL allowlist, consent, page budget and abort signal. Extraction can consume Tavily credits and HTTP 200 alone does not establish success. Fix the active icon disappearing during generation by rendering the icon independently of the disabled touch state. Native runtime unchanged. Full agent stop-on-denial, retry policy and memory remain planned for 0.2.2. Phone acceptance pending.

## 0.2.1.3 — execution policy and reliability
Local Agent/web modes opt into sequential tool dispatch and typed refusal handling. A denied operation stops all remaining actions in that task and displays a deterministic cancellation message, without another model completion. Search/read 401, 403 and 429 disable the affected tool for the current task, including removal from subsequent tool schemas. Two identical failed calls block further identical calls; changed arguments may still recover. Stock runner behavior remains parallel when this policy is not enabled. Add explicit evidence-grounding instructions (not a guarantee against hallucination), and expose uname -r through the existing native uname -a command. No native changes. Context compaction and full evidence verification are not implemented in this patch. Device tests pending.

## Planned permission policy (after 0.2.1.3 acceptance)
User feedback: distinguish a rejected tool/method from a prohibited action and from cancellation of the entire task. Preserve independent problem solving without repeated permission prompts. Design explicit decisions: allow once; allow this class of operations for this task; reject this method and continue using permitted alternatives; prohibit the action/target across tools; stop the task. Dismissal is fail-closed. Never infer expanded permission from the model's text; persist explicit decisions in a run-local policy and recheck before execution, including alternative executors. Do not retry a rejected method in the same scope without a fresh user instruction. Allow safe read-only steps after method rejection. Plan approval presets in Agent settings: manual confirmation (default), auto-approve preauthorized low-risk operations in selected workspaces and public web searches, expanded access to explicitly granted tools/workspaces for a selected session or task. OS permissions, network/data scope, critical irreversible operations, external execution consent and user stop remain enforced; no implicit unrestricted filesystem, shell or credential access. Provide visible active policy, audit history, immediate revoke/stop, and reset temporary grants on task end. Test each decision, alternative tool after method rejection, cross-tool denial enforcement, cancellation, and no repeated approval prompts. Keep current 0.2.1.3 fail-closed refusal behavior until the scoped policy is implemented and tested. Context compaction remains 0.2.2 milestone; permission presets can follow independently.

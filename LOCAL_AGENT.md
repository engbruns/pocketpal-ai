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

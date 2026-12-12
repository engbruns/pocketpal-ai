# Local Agent — состояние проекта и восстановление контекста

**Дата:** 2026-12-12. **Ветка:** local-agent. **Цель:** 0.5.0-alpha, не 0.4.0. Этот файл — точка входа для нового чата или нового исполнителя. Не полагаться на память чатов как на источник истины.

## Базовая версия и проверка пользователем

- Native core 0.2.0, app ID com.engbruns.localagent, существующая тестовая подпись. Не удалять приложение или GGUF при обновлении. Runtime на скриншоте: `0443c48ff75705acbdb435a35c13e947cf20958fffc1e8196d6331863563caa9`.
- 0.2.2 Agent Core & Memory, revision `0f2f185424b9a322475c4022d9295cafa847b697`, [Actions #9](https://github.com/engbruns/pocketpal-ai/actions/runs/48912455431), [release](https://github.com/engbruns/pocketpal-ai/releases/tag/local-agent-js-0f2f185424b9). TypeScript, targeted regressions, bundle and publishing all passed.
- User screenshots confirm local model Qwen3.5-4B-Q4_0.gguf, web_search invocation, result/details display and memory compaction. User reported search works; factual correctness failed. One observed run 16.30 tokens/s, TTFT 16.435 s, compaction 7595→1200 tokens; another 7241→1378. Not a benchmark; no causal claim that compression caused the failure.
- Native runtime compatibility and actual SHA of 0.2.2 independently checked from local ZIP bytes and release metadata. Device import first showed mismatch; exact phone-selected file unknown. User later demonstrated 0.2.2 functionality after receiving a verified ZIP; cannot establish why first selection mismatched.

## Release checklist — mandatory, no guessed hashes

1. Read branch head and matching commit CI run. Require typecheck, relevant tests, package and publish jobs green; don't present a pending build as downloadable.
2. Open exact release via GitHub API GET /repos/engbruns/pocketpal-ai/releases/tags/<tag>. Identify asset by exact name, revision, size and digest. For JS update choose **LocalAgent-JS-update.zip**, not GitHub auto Source code ZIP nor outer Actions artifact.
3. Download the matching artifact, extract the inner update ZIP and SHA256SUMS.txt. Independently compute SHA-256 of exact inner file bytes (sha256sum or hashlib), compare to SHA256SUMS and release asset digest. Check ZIP integrity, manifest revision and runtime, and inner bundle hash. If tools unavailable, disclose what was verified (e.g. release metadata only) rather than pretending byte validation.
4. Send user direct release link and one copyable 64-hex SHA-256 **for the exact downloadable file** plus size/revision. Do not mix the outer Actions digest, asset digest, manifest.bundleSha256 or native runtime fingerprint. If user receives mismatch, compare exact bytes/size and request the actual selected file if needed. Never bypass integrity checks.
5. For 0.2.2 reference: inner ZIP 4,839,669 bytes, SHA-256 `98896c0d6ea9dc51e58690fe37254914ec00713fa9be330ad820a6b9cc11c05d`. Outer Actions artifact digest `ecadea48e0b78a12085259b07eb3e38cbaebaa8e0d6e2f28f0a4f40d698b5b44` is NOT the update hash. Inner bundle SHA-256 `724a463b54c4e7e97e9a640f90f23ba9a80b46b6e9730a6fc46025b88387055b` is also NOT the update hash. Asset digest confirmed via GitHub; local file bytes independently hashed. Preserve native fingerprint.
6. Stop tasks before manual Dev Center import; restart, test, retain native recovery rollback. SHA establishes integrity, not publisher identity. No credentials in docs or logs.

## Regression incident: MYRMECOLOGY-001

User: "Найди в интернете кто такой Захаров в мирмекологии". Actual model call: {"query":"Захаров микробиология исследователь"}. Search returned 5 irrelevant results. User corrected "Не микробиологии а мирмекологии наука о муравьях" and then supplied "Это не он, посмотри в интернете ещё раз. Подсказка: он является автором муравей семья колония". The model continued asserting no known researcher existed, eventually answered in English. Correct target for test fixture: Анатолий Александрович Захаров, «Муравей, семья, колония», 1978; bibliographic source to verify on live search, not hardcode in agent. The initial malformed query is directly observed; actual later queries not visible, do not claim no retry occurred. Compaction may amplify error but cause is unproven.

## Current development checkpoint (target alpha, NOT full alpha)

SearchGuard: opt-in for web-only mode, preflight from short explicit user request or a clear correction linked to a recent user search; preserve literal subject terms, never rely on earlier assistant claims; one bounded alternate query after lexical mismatch. Both requests go through normal registry and approval policy. If no sufficiently relevant hits, close with explicit limitation rather than generating unsupported negative claim. Lexical screening is not semantic/factual verification. Language preference in search prompt; not a hard language classifier/rewrite. Mixed mode, arbitrary multilingual intent and complex tasks need additional work. Tests added for fixture and runner including denial. No new native dependencies or ABI changes.

**Status at commit:** source changes and fixtures authored; CI/device acceptance pending. This is a JS checkpoint toward 0.5.0-alpha, not the completed full APK. No production version claim until full plan and gates pass.

## Remaining work / handoff

- [Current full roadmap](LOCAL_AGENT_050_PROTOTYPE_PLAN.md), [source playbook](LOCAL_AGENT_050_SOURCE_PLAYBOOK.md), [legacy history](../LOCAL_AGENT.md). 0.4.0 document superseded. No direct copy of competitor product code; reference documentation includes licensed excerpts, Locus spec-only.
- Next: check exact commit CI, provide release SHA only after validation, run device MYRMECOLOGY-001 + denial/mixed/ordinary chat/compaction; measure real query and results. Then contracts, scoped SAF, Termux RUN_COMMAND, AutoPie, Accessibility, USB, durable tasks, verification/discovery, Skills/Hooks, provider orchestration/MCP, UI/diagnostics and full alpha APK.
- Update this state file after each important commit/test/release and append observed failures, remediation, verification, pending checks. Always distinguish static review, mocked tests, CI and actual phone tests. Do not mark an unimplemented item complete.

## Prototype branch: first native workspace checkpoint

`prototype/0.5.0` branched from `2d50bece6fa2422294e77b439199a8664efd9731`. Added SAF document-tree selection/revocation in settings, per-root persisted OS grants, list/stat/read and create-new-file/folder with read-back. No overwrite/delete/move, no shell path conversion, text limits; each external write requires explicit approval. Native and JS compilation and device tests pending; new native fingerprint means a new APK is required. This is not a full alpha release.

## Prototype branch: external execution and native CI

Added Termux RUN_COMMAND Python/Bash source execution with explicit approval, callback and 45 s unknown status, no automatic retry after uncertain outcome; old bridge retained. Added AutoPie documented existing recipe invocation, own UI, synchronous result, bounded permitted log; callback timeout yields unknown. Added exact Android launcher inventory/launch and USB enumeration (no permission escalation, serial or flash). Version 0.5.0-alpha.dev1 / code 165; app ID and test signing unchanged. Native and JS CI enabled on prototype branch; public publishing restricted to local-agent. Release notes and step summary now include exact downloadable asset SHA-256 and size; ZIP integrity, manifest revision and inner hash checked at publish. Compile and device verification pending. Remaining: binary/batch SAF, accessibility, durable run manager, tool discovery, skills/hooks, model providers/subagents/MCP and ESP32 flash pipeline. No full alpha release claim.

## Prototype branch: small-model agent harness

Implemented run-local tool discovery over existing allowed registry schemas, multilingual keyword ranking, up to 5 visible schemas plus search-catalogue tool; local_memory/web tools pinned if enabled. No permission grants, no new registry; stock/web-only modes unchanged. Implemented deterministic trimming of old long tool outputs with exact archived entry handles before semantic compression; preserved newest tool round and user turns, included earlier user corrections in fallback summary. Uncertain external outcome now stops the whole run before another side effect, with deterministic limitation rather than LLM-generated success. Added focused regression tests; compile/CI and phone acceptance pending.

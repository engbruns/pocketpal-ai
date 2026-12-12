# 0.5.0-alpha — acceptance checklist

Status: testing prerelease candidate; physical device acceptance pending. Prototype branch only. Tests below require actual observations;
a model's assertion of success never constitutes acceptance.

| ID | Test | Expected evidence |
|---|---|---|
| A01 | Clean APK install, native fingerprint, JS version and matching Dev Center update | Device diagnostics and SHA-256 of exact APK/inner ZIP; reject mismatching runtime |
| A02 | MYRMECOLOGY-002 and a separate ordinary question requiring autonomous search | Preserved literal names/terms; autonomous search/retry; relevant results; no obligatory preflight for ordinary agent tasks |
| A03 | Local text file create/read/hash; deny overwrite | Observed file and matching SHA; denial leaves original intact |
| A04 | SAF disposable folder, copy/rename/provider-supported move | Source/target inspection and verified SHA; collision rejected |
| A05 | SAF batch preview and commit, 10 then 1000 disposable files | Exact names and counts; SHA preserved; cancellation or failure journals; no blind replay |
| A06 | Termux allowed/denied; Python and Bash; AutoPie configured test recipe | Actual stdout/exit or callback; denial no dispatch; timeout unknown, not success |
| A07 | Run interrupted after pending receipt; reopen | Pending/unknown visible, no automatic replay |
| A08 | Import disabled SKILL, enable it, note hook and deny hook | Run-local visibility only; denial before dispatch |
| A09 | Calculator scoped Accessibility, stale snapshot, task end | Correct visible result, stale rejected, scope revoked; no access outside selected app |
| A10 | Local planner/reviewer; configured cloud consultation | Shared budget, advisory text only; exact approved remote payload; cancellation |
| A11 | Test MCP server list and harmless call; deny and timeout | Exact schema, valid output, no unsolicited connection, unknown on ambiguous effect |
| A12 | Foreground notification and Stop; screen lock | Native stop flag, JS cancellation when scheduled, no false guarantee of survival |
| A13 | USB connect/deny/allow/disconnect; compile a user-chosen test project using discovered external CLI or app | Observed descriptors, permission status, actual executable availability, exit and artifact hashes; no domain-specific tool |
| A14 | Known test board via any compatible installed programmer (CLI, API, app or approved recipe) | Actual flash and independent readback/serial verification. Blocked until compatible executor/board available |
| A15 | Diagnostic report | No keys, URLs, paths, prompts, device identifiers or installed app names |
| A16 | Discover unrelated installed tools (e.g. FFmpeg, Git, CAD or a custom CLI); detect missing dependency | Same generic adapters, actual command availability, approved execution, verified output; no dedicated runtime talent or silent install |
| A17 | Analyze a user-selected disposable Markdown vault with nested folders and >80 entries, without application-specific talent | Traverse all pages using observed tokens; report coverage, inaccessible files, link graph and source paths; preserve notes; reject stale listing token; no automatic access to app-private data |

Build gates: current-head TypeScript, targeted regression suite, JS bundle and
production Android APK, payload and fingerprint checks. Native naming unit fixture
must also be executed; device tests are separate. Do not mark A14 complete merely
because handoff returned ok. No claim of restart/resume scheduler, full YAML/SDK
MCP, generic USB flashing, or parallel autonomous subagents.

Release: the user authorized a testing prerelease before phone acceptance. Publish only after exact-head TypeScript, regression tests, native naming test, Android build/payload/signature and matching JS ZIP/runtime checks. Do not mark the release device-accepted or merge it to stable until physical tests pass. Verify the
exact downloaded APK and inner update ZIP separately, not GitHub Actions outer ZIP
or Git blob/commit SHA. Record release URLs, byte sizes, file SHA-256, native
fingerprint, exact commit and device acceptance results in LOCAL_AGENT_STATE.md.

# Agent Instructions

Before opening a pull request:

- `yarn lint`, `yarn typecheck` and `yarn test` pass. PRs with failing CI are not reviewed.
- One logical change, on a feature branch off the latest `main`. Follow the existing pattern for what you're changing; don't add parallel stores, registries or abstractions.
- Edit only `src/locales/en.json`; other locales come from Weblate.
- Run the change on at least one platform (device, simulator or emulator) and say on the PR how you verified it. For visible UI changes, attach screenshots or a recording to the PR. Never claim a check you didn't run.
- E2E builds and specs: `e2e/README.md`. Maintainer workflows, for reference: https://github.com/a-ghorbani/pocketpal-dev-team

## Local Agent fork handoff

For work on `local-agent`, read [docs/LOCAL_AGENT_STATE.md](docs/LOCAL_AGENT_STATE.md) first, then [the 0.5.0-alpha plan](docs/LOCAL_AGENT_050_PROTOTYPE_PLAN.md). Preserve upstream instructions for upstream PRs; fork commits follow the user-approved working branch and native/JS release gates. Update state with verified commit/build/phone outcomes and exact release asset hash procedure; never guess checksums or claim unrun tests. Reference excerpts are not product patches.

For `prototype/0.5.0` and future integration branches, also read the [source playbook](docs/LOCAL_AGENT_050_SOURCE_PLAYBOOK.md), especially the 2026-12-14 reuse-first addendum, and [device tests](docs/LOCAL_AGENT_050_DEVICE_TESTS_RU.md). Prefer existing audited MIT/Apache components or official external runtime interfaces; retain provenance/notice and dependency license checks. Reference excerpts are not product patches. Do not copy GPL/AGPL implementations into MIT-only product without an explicit licensing decision. Preserve alpha baseline, use isolated POC branches and test real permission enforcement before replacing agent runtime. Docs-only heads do not imply new binaries; use recorded exact code revision for releases and verify inner ZIP bytes.


## 2026-12-18 — Legacy architecture checkpoint

Read [Legacy architecture and roadmap](docs/POCKETPAL_LEGACY_ARCHITECTURE.md) before planning subsequent fork work. User-approved mode names are Cloud / Hybrid / Local (not Survival). Preserve reuse-first, adaptive harness and existing permission gates; do not treat roadmap features as implemented. This checkpoint is documentation only.


## 0.6.0 demonstration candidate
Read [ESP32-C3 / Hybrid acceptance checklist](docs/POCKETPAL_060_DEMO.md) before changing the demo path. Preserve the existing permission gates, pinned third-party licenses and explicit distinction between ROM flash verification, main.py readback, boot and physical behavior. Do not claim physical acceptance before user/device evidence.


## Vision and Everyday Agent checkpoint
Read [POCKETPAL_062_VISION.md](docs/POCKETPAL_062_VISION.md) for attachment, clipboard, screen, permission and quota requirements. Keep scope explicit, no background clipboard capture, protected screen bypass or inferred subscription percentages. Preserve ESP/Hybrid baseline and outstanding Reliable Agent/Legacy work.


Read [prospective directions](docs/POCKETPAL_PROSPECTIVE_DIRECTIONS.md) for Unsloth/Experiential Labs/model routing. Do not mark roadmap items implemented without tests.


## Screen Agent checkpoint
Read [POCKETPAL_063_SCREEN.md](docs/POCKETPAL_063_SCREEN.md). Preserve one explicit bounded app/task consent, native task binding, protected control checks, post-action verification, no passive capture, no pixels in tool logs and no cross-app scope escalation. Do not equate source/CI success with verified Android behavior.

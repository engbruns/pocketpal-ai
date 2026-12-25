# PocketPal 0.6.0-alpha — ESP32-C3 + Hybrid demo

Status: implementation candidate, not physical hardware acceptance. Target: a spare ESP32-C3 SuperMini with native USB Serial/JTAG (303a:1001), >=4 MiB flash, rev3+ for the official MicroPython profile. Other boards/USB-UART bridges and Arduino C++ compilation not supported by this first integrated path. No root, PC or Termux required for the implemented native C3 path; real compatibility still must be checked.

## What is new
- Cloud: selected remote model can call local_esp directly via the existing permission-reviewed AgentRunner.
- Hybrid: select an installed GGUF in Agent settings, enable remote device tools, then tap Cloud in the chat header to enable Hybrid. local_delegate runs a temporary CPU local context (4096 tokens) inside the remote generation lease; child gets its own instructions and explicit subset of parent tools. No model selection change, nested delegation or cloud fallback. Direct tools remain available in Hybrid. Worker is loaded/released per delegation, so latency/heat depend on model and phone.
- Local: local_esp is available in normal local agent mode. Hybrid is process-only and off after restart; worker selection persists. The existing per-call user consent and USB OS prompt are retained, including delegated calls.
- ESP: status, prepare_runtime (official fixed MicroPython v1.29.0 HTTPS URL, app-private cache), rom_info, install_runtime (exact staged hash, chip identity/size/security checks, native flash+MD5 verification), probe, deploy (syntax-check, staged write, existing main.py backup, exact readback), run and monitor. Native ROM loader uses pinned Apache-2.0/MIT components, see android/app/src/main/jni/pocketesp/THIRD_PARTY.md. No raw eFuse/security changes, erase-all, arbitrary URL or offset. SHA from download identifies staged bytes, not an independently published signature.
- UI Agent tab contains non-LLM USB discovery/cache and prepare_runtime buttons.

## Before the event
1. Install the full APK over the old version, preserve signing/data. Do not install JS-only ZIP into older native core. Verify release metadata, SHA-256 and actual bytes before distributing.
2. Connect USB-C data/OTG cable to a spare C3 board; enable OTG if required by phone; disconnect actuators and external loads. Verify board USB VID/PID and actual flash capacity/revision, not just marketing name. If no device in status, check cable/OTG and Android USB permission. USB permission is app-specific.
3. In Agent settings run ESP status, prepare official MicroPython on phone with network while available. Official source: https://micropython.org/download/ESP32_GENERIC_C3/. Existing MicroPython board can skip install and start at probe.
4. For first install on blank/test board, manually hold BOOT, press RESET and release BOOT, reconnect if necessary; refresh device ID. Ask cloud: “Подготовь MicroPython для подключённой ESP32-C3; проверь ROM и размер flash, запроси подтверждение записи, прошей только официальной подготовленной версией.” Confirm exact board and digest; after successful verified install manually reset without BOOT. Official MicroPython recommends erase-first on previously used boards: this alpha deliberately has no erase-all; if existing flash layout interferes, provision a spare board using standard Espressif tooling before demo. Do not repeatedly flash an uncertain board.
5. Ask cloud to probe REPL. The probe interrupts running code; do not use on active equipment. If no REPL, report failure, inspect physical board/reset. Successful flash verification alone is not boot proof.
6. Select a downloaded small local model with actual tool calling (1–4B suggested), enable Agent mode and remote device tools; set iteration count sufficient for task (existing setting). Use fresh chat with no refusal lock. Verify cloud model and local worker independently before corporate event.
7. Perform two real runs. Cloud prompt: “Подключил ESP32-C3 SuperMini. На моей запасной плате подтверждён вывод светодиода GPIO8, активный LOW. Напиши MicroPython-программу, которая мигает светодиодом раз в секунду и раз в цикл печатает PP_DEMO_OK. Сохрани как main.py, проверь байты, запусти и покажи фактический вывод. Если GPIO или плата не подтверждены — спроси.” GPIO8/active LOW are example, verify this exact board or use a user-specified external LED with resistor and safe pin. Never assume every C3 board has this LED. Hybrid prompt: “В режиме Hybrid поручись локальному исполнителю: на этой же тестовой плате измените программу на три короткие вспышки и одну длинную. Передай ему конкретный исходник и USB ID, пусть вызовет local_esp deploy/run, проверь его фактические receipts. Не сообщай успех без проверки.” Prefer direct cloud fallback when child cannot follow schema.
8. For public demonstration show visible LED and actual serial marker. Reboot/unplug-replug and verify persistent main.py. Compare child receipt against board output, not merely child prose. Keep known-good MicroPython board as fallback, USB data cable, backup device and APK. Cloud network needed for Astra; Local can execute cached/preinstalled functions without remote LLM (external tools may use network).

## Acceptance gates
| ID | Evidence required |
|---|---|
| D1 | APK CI includes JNI both ABIs, codegen, TS/Jest and signatures; release exists. |
| D2 | Android enumerates one selected C3 USB candidate, grants actual permission. |
| D3 | ROM identifies ESP32-C3, correct flash capacity and security; approved pinned runtime writes with native MD5 and byte count. |
| D4 | Physical reset; MicroPython identity observed over USB. |
| D5 | Generated main.py compiled and read back byte-for-byte; old main preserved if applicable. |
| D6 | Restart; actual console marker and visible LED pattern, persistence after power cycle. |
| D7 | Cloud/Hybrid switch; local GGUF loaded without changing selected cloud model, child invokes actual tools, reports receipts, context releases, parent continues. |
| D8 | Denied/cancelled or uncertain operations stop; no blind retries or accidental extra board. |
| D9 | Direct cloud and local modes independently run same small known case. |

Do not label D2–D9 as passed on the basis of CI or mock tests. Current no real device access in development environment. Native USB reset is manual, no general C++ build toolchain, no full autonomous Legacy workflow, no guaranteed worker model compatibility. The actual LED physical observation requires user.

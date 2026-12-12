# PocketPal Local Agent 0.5.0-alpha — инженерная шпаргалка по исходникам

Дата: 2026-12-12. Назначение: постоянный справочник разработчика, а не исполняемый модуль. Целевой релиз 0.5.0-alpha заменяет ранее планировавшийся 0.4.0-alpha; 0.2.2 остаётся базовой версией.

> **REFERENCE ONLY — НЕ КОПИРОВАТЬ В PRODUCT SOURCE.** Дословные блоки ниже приводятся исключительно для чтения и анализа на условиях исходных лицензий. Не переносить их в src/, android/, tests/ или JS Bundle механическим копированием. Реализовывать функциональные контракты самостоятельно в архитектуре PocketPal. Лицензии и уведомления приложены. Смена языка или имён не является автоматически независимой реализацией. Настоящий clean-room требует раздельных ролей анализа и реализации; разработчик, читающий этот документ с кодом, не является «чистым» исполнителем. Для Locus не включён AGPL-код: независимому исполнителю передавать только функциональную спецификацию и тесты, без исходников.

## Карта проектов

### PP — a-ghorbani/pocketpal-ai

Исходная React Native оболочка: локальные GGUF, Pal, чаты, реестр талантов. Сохраняем платформу и совместимость обновлений.

Лицензия: MIT. [Зафиксированная ревизия](https://github.com/a-ghorbani/pocketpal-ai/tree/d6058acc32e9bcadb7f3549129e9304a7586c21a) `d6058acc32e9bcadb7f3549129e9304a7586c21a`.

### LI — riceharvest/LocalIntelligence

Android-агент с акцентом на малые модели, структурированные вызовы и детерминированный контроль.

Лицензия: Apache-2.0. [Зафиксированная ревизия](https://github.com/riceharvest/LocalIntelligence/tree/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0) `f7f9d9fcfe63a73050e83618e89b2ec1691b35f0`.

### AE — aether-aiagent/aether

Рабочие пространства, долговечные задачи, проверки, skills, hooks и провайдеры.

Лицензия: MIT. [Зафиксированная ревизия](https://github.com/aether-aiagent/aether/tree/1217dae3280982137410b96eaa38fc17527138d3) `1217dae3280982137410b96eaa38fc17527138d3`.

### OJ — tokenarc/open-jarvis

Компактное управление приложениями через Android Accessibility.

Лицензия: MIT. [Зафиксированная ревизия](https://github.com/tokenarc/open-jarvis/tree/04873998933830ce582018fe4664ebce5ec64d2f) `04873998933830ce582018fe4664ebce5ec64d2f`.

### AP — cryptrr/AutoPie

Android runner пользовательских Bash/Python-сценариев, внешний вызов готовой команды, триггеры и workflow.

Лицензия: Apache-2.0. [Зафиксированная ревизия](https://github.com/cryptrr/AutoPie/tree/456e233b679e951010c9bbc2a829b467fdcc0f20) `456e233b679e951010c9bbc2a829b467fdcc0f20`.

### LO — springmusk026/locus

Референс агентной надёжности и обнаружения инструментов; только функциональные требования, без включения исходного AGPL-кода.

Лицензия: AGPL-3.0 (предыдущий аудит). [Зафиксированная ревизия](https://github.com/springmusk026/locus/tree/d5e5470e38b24bf0cffa94532e8e2e7fd0fad76c) `d5e5470e38b24bf0cffa94532e8e2e7fd0fad76c`.

## Как пользоваться

1. Выбрать механизм и прочитать его контракт, ограничения, тесты. 2. Проверить текущий код PocketPal и существующие интерфейсы. 3. Изучить первоисточник только на стадии анализа. 4. Спроектировать самостоятельную реализацию. 5. Добавить тесты по наблюдаемому поведению, не копировать чужие тесты. 6. Зафиксировать происхождение архитектурных идей, изменения, результаты тестов и лицензии. 7. Не считать статический аудит доказательством работы на устройстве.

## PocketPal и LocalIntelligence: механизмы и дословные выдержки

### 1. Реестр инструментов (PP)

**Что интересует:** TalentRegistry: имя → экземпляр движка; opt-in через Pal, без связи с идентификатором Pal.

**Реализация у нас:** Расширить действующий registry метаданными, capability probe и фильтрацией по профилю; не создавать второй реестр.

**Приёмка:** Регистрация, неизвестное имя, выключенный инструмент, сохранение действующих Pal.

**Происхождение:** [src/services/talents/TalentRegistry.ts, строки 10–36](https://github.com/a-ghorbani/pocketpal-ai/blob/d6058acc32e9bcadb7f3549129e9304a7586c21a/src/services/talents/TalentRegistry.ts#L10-L36); blob `b113c916ae36b5c7a197f504021012082497b549`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````typescript
export class TalentRegistry {
  private engines = new Map<string, TalentEngine>();

  register(engine: TalentEngine): void {
    this.engines.set(engine.name, engine);
  }

  get(name: string): TalentEngine | undefined {
    return this.engines.get(name);
  }

  has(name: string): boolean {
    return this.engines.has(name);
  }

  /** Return all registered engines. */
  getAll(): TalentEngine[] {
    return Array.from(this.engines.values());
  }

  /** Test helper: clear all registered engines. */
  reset(): void {
    this.engines.clear();
  }
}

export const talentRegistry = new TalentRegistry();
````

### 2. Управление агентным циклом (LI)

**Что интересует:** Оркестрация отдельных шагов, bounded loop и результат выполнения.

**Реализация у нас:** Оставить AgentRunner владельцем цикла; разделить подготовку контекста, генерацию, валидацию и исполнение. Бюджет шагов/времени, остановка пользователя.

**Приёмка:** Бесконечная модель, отмена, исчерпание бюджета, успешный tool→answer.

**Происхождение:** [core/src/main/kotlin/dev/localintelligence/core/agent/AgentController.kt, строки 791–855](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/core/src/main/kotlin/dev/localintelligence/core/agent/AgentController.kt#L791-L855); blob `9de029880d51ea552e5f6d6595dc002df19cb406`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    private suspend fun loop(): AgentResult = when (val outcome = runSteps()) {
        AgentResult.StepLimitReached -> wrapUp(outcome)
        is Stop -> if (outcome.kind in StopKind.ANSWER_FIRST && trace.any { it.kind == StepTrace.Kind.TOOL_CALL && it.success }) {
            wrapUp(outcome)
        } else {
            outcome
        }
        else -> outcome
    }

    private suspend fun runSteps(): AgentResult {
        while (step < config.maxSteps) {
            if (cancelled) return AgentResult.Cancelled
            // A person is waiting. After this many lookups the last answer comes from what was found (see [loop]).
            if (lookupCounts.values.sum() >= MAX_LOOKUPS_PER_RUN) return AgentResult.StepLimitReached
            step += 1
            metrics?.beginStep(step)

            // Selection happens every step, not once: after the first tool result
            // the useful tools usually change. It only ever adds to the session's
            // list, so the prompt's start stays the same (see [selectTools]).
            val visible = selectTools()
            // A turn boundary: the one place a compaction costs nothing extra,
            // because the new user turn has to be prefilled anyway.
            if (step == 1) compactIfNeeded(boundary = true, visible = visible)
            // Stream whenever the backend can. generate() is the same code path
            // with a null sink, so this is not a second implementation to keep in
            // sync. Streaming is what lets the repetition watch below cut a loop
            // while it forms, rather than after the whole output budget is spent.
            // What the model may call: the listed tools plus any it found with
            // tools.find, which the prompt does not list (their descriptions are
            // in the lookup's result). With tool lookup on, every enabled tool.
            val callable = withDiscovered(visible)
            // The blocked tools stay in [callable] for parsing and validation, so a call to one is
            // refused with its reason (see [handleCall]). Only the request drops them.
            val request = buildRequest(visible, callable.filter { it.definition.name !in runBlocked })
            // StreamingModelBackend is a separate, OPTIONAL interface, so the
            // loop asks whether this backend has it rather than assuming. A
            // backend that cannot stream still works, it just returns one blob:
            // capability detection, not a cast that throws on a cold path.
            val streaming = model as? StreamingModelBackend
            // Set by the watch when the reply has become a repetition loop. The watch
            // cancels the generation through model.cancel(), not this.cancel(), which
            // would be sticky for the whole run.
            val loopTripped = AtomicBoolean(false)
            val watch = RepetitionWatch()
            val generation = if (streaming != null) {
                streaming.generateStreaming(request) { token ->
                    // A sink that throws must not kill the run: the model has
                    // already produced the token and the transcript still needs
                    // it. Swallowing here keeps a UI bug from turning into a
                    // failed generation the user cannot explain.
                    if (onToken != null) runCatching { onToken(token) }
                    if (!loopTripped.get() && watch.feed(token)) {
                        loopTripped.set(true)
                        model.cancel()
                    }
                }
            } else {
                model.generate(request)
            }
            metrics?.recordGeneration(generation)
            metrics?.endPhase(StepTrace.Kind.GENERATION, generation.stopReason == StopReason.COMPLETED)
            val completed = generation.stopReason == StopReason.COMPLETED

````

### 3. Выбор инструментов для малой модели (LI)

**Что интересует:** Выбор видимых инструментов на текущем шаге.

**Реализация у нас:** Короткий shortlist из включённых Talent; отдельно явный поиск каталога. Не передавать весь каталог 4B-модели.

**Приёмка:** Инструмент найден по русскому запросу; отключённый не выдаётся; native tool calling не ломается.

**Происхождение:** [core/src/main/kotlin/dev/localintelligence/core/agent/AgentController.kt, строки 1998–2040](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/core/src/main/kotlin/dev/localintelligence/core/agent/AgentController.kt#L1998-L2040); blob `9de029880d51ea552e5f6d6595dc002df19cb406`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    private fun planTurnTools(): List<AgentTool> {
        // A scoped run lists its scope's tools in full (see [selectTools]) and describes nothing extra.
        // Planning here would rewrite the conversation's list from the scope, and the next unscoped
        // run would inherit that narrower list.
        if (sessions.toolScope != null) return emptyList()
        val all = tools.all()
        val byName = all.associateBy { it.definition.name }
        // With tool lookup on the model decides, so nothing is picked for it here: the list is the
        // core tools and tools.find, and the model loads the rest itself (see [ToolFinder]).
        if (config.toolLookup) return planLookupTurnTools(byName)
        val wanted = try {
            toolSelector.select(task, sessions.currentKeywords(), all, config.maxVisibleTools)
        } catch (t: Throwable) {
            all.take(config.maxVisibleTools)
        }
        val kept = sessions.epochTools.filter { it in byName }
        if (useNativeToolFormat) return planNativeTurnTools(wanted, all, byName)
        val mustHave = mustHaveTools(byName)
        if (kept.isEmpty() || kept.size != sessions.epochTools.size) {
            val next = (mustHave + wanted.map { it.definition.name }).distinct()
            log("tool list set: ${next.joinToString()} (the prompt is prefilled from the tool list on)")
            sessions.epochTools.clear()
            sessions.epochTools += next
            sessions.discoveredTools.clear()
            return emptyList()
        }
        val listed = kept.toSet() + sessions.discoveredTools
        val extra = wanted.filter { it.definition.name !in listed }
        if (extra.isNotEmpty()) {
            sessions.discoveredTools += extra.map { it.definition.name }
            log("tools described in this turn instead of the list: ${extra.joinToString { it.definition.name }}")
        }
        return extra
    }

    /**
     * Tool lookup on: the list is [nativeCoreTools] in every conversation and nothing is
     * described per turn. The same set in every conversation keeps the cached prefix the same,
     * and the model asks for any other tool through tools.find, whose listing names them all.
     *
     * WHY NO WORD-MATCHED PICKS: the match only ever showed the model the tools a word happened
     * to hit, and the model never learnt the others existed. The listing does that instead.
     */
````

### 4. Защита от циклов (LI)

**Что интересует:** Нормализация аргументов, счётчик повторов, отслеживание отсутствия прогресса и недоступных инструментов.

**Реализация у нас:** Канонический JSON, fingerprint операции и результата, лимиты повтора с исключением для разрешённого polling; сброс на реальный прогресс.

**Приёмка:** Перестановка ключей, одинаковый вызов, меняющийся результат, легитимный polling.

**Происхождение:** [core/src/main/kotlin/dev/localintelligence/core/agent/LoopDetector.kt, строки 17–100](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/core/src/main/kotlin/dev/localintelligence/core/agent/LoopDetector.kt#L17-L100); blob `ae3f71f0f8cb932b71fc9b346809dfdc985d092a`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
class LoopDetector(
    private val blockAfter: Int = 3,
    private val warnAfter: Int = 2,
    private val noProgressLimit: Int = 3,
) {
    private data class Key(val tool: String, val args: String)

    private val seen = LinkedHashMap<Key, Int>()
    private val errorsByTool = LinkedHashMap<String, Int>()
    private val unavailable = LinkedHashSet<String>()

    /** Consecutive tool calls that produced an observation identical to the last one. */
    private var noProgressStreak = 0
    private var lastObservation: String? = null

    /**
     * BLOCK ends the run: the same call with identical arguments a third time.
     * REFUSE does not: the tool failed twice, so this call is not run, and the
     * model is told so and can try something else or answer.
     */
    enum class Verdict { ALLOW, WARN, BLOCK, REFUSE }

    /**
     * Canonical form used for identity: tool name + normalized arguments.
     * Key order must not matter, so we sort entries recursively.
     */
    fun normalize(args: ToolArgs): String = canonical(args)

    private fun canonical(element: kotlinx.serialization.json.JsonElement): String =
        when (element) {
            is kotlinx.serialization.json.JsonObject ->
                element.entries.sortedBy { it.key }.joinToString(",", "{", "}") { (k, v) ->
                    "\"$k\":${canonical(v)}"
                }
            is kotlinx.serialization.json.JsonArray ->
                element.joinToString(",", "[", "]") { canonical(it) }
            else -> element.toString()
        }

    fun check(toolName: String, args: ToolArgs): Verdict {
        val key = Key(toolName, normalize(args))
        val count = (seen[key] ?: 0) + 1
        seen[key] = count
        // WHY a failed tool is refused but the run goes on: two identical failures
        // say the tool is not working right now (no network, a missing permission),
        // not that the task is hopeless. The call is not run, and the model is told
        // so; it can answer or use another tool. Only the same call with the same
        // arguments a third time ends the run.
        return when {
            count >= blockAfter -> Verdict.BLOCK
            toolName in unavailable -> Verdict.REFUSE
            count >= warnAfter -> Verdict.WARN
            else -> Verdict.ALLOW
        }
    }

    /** Record a tool outcome so repeat-failure detection works. */
    fun recordResult(toolName: String, observation: String, success: Boolean, error: ToolError? = null) {
        if (observation == lastObservation) noProgressStreak++ else noProgressStreak = 0
        lastObservation = observation

        if (success) {
            errorsByTool.remove(toolName)
        } else if (error !is ToolError.InvalidArguments) {
            // Bad arguments are the model's own fixable input, not a broken tool.
            val n = (errorsByTool[toolName] ?: 0) + 1
            errorsByTool[toolName] = n
            if (n >= 2) unavailable += toolName
        }
    }

    /** True when the agent has stalled and the loop should stop. */
    fun hasStalled(): Boolean = noProgressStreak >= noProgressLimit

    fun isUnavailable(toolName: String): Boolean = toolName in unavailable

    fun reset() {
        seen.clear()
        errorsByTool.clear()
        unavailable.clear()
        noProgressStreak = 0
        lastObservation = null
    }
}
````

### 5. Парсер структурированных действий (LI)

**Что интересует:** Разбор вызова, проверка имени инструмента и аргументов.

**Реализация у нас:** Native tool calling при наличии; fallback только в специально выделенном протоколе. Не выполнять обычный Markdown или произвольные code fences. Ограниченная коррекция синтаксиса, далее schema validation.

**Приёмка:** Неизвестный tool, двойные ключи, неправильные типы, текст без вызова, обрезанный JSON.

**Происхождение:** [core/src/main/kotlin/dev/localintelligence/core/agent/ActionParserImpl.kt, строки 107–160](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/core/src/main/kotlin/dev/localintelligence/core/agent/ActionParserImpl.kt#L107-L160); blob `53d5d2bb9fffa4b99942c9adff8bfecfd31146d3`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    private fun parseTool(raw: String, tagStart: Int, allowedTools: Set<String>): ActionParseResult {
        val openEnd = raw.indexOf('>', tagStart)
        if (openEnd < 0) {
            return malformed("Unterminated <tool> tag.", raw)
        }
        val attrs = raw.substring(tagStart + TOOL_OPEN.length, openEnd)
        val name = nameAttribute(attrs)?.trim().orEmpty()

        if (allowedTools.isEmpty()) {
            // The model was offered nothing, so a tool call is definitely wrong.
            return malformed(
                "No tools are available this turn, so a tool call cannot be correct. " +
                    "Reply with <respond>your answer</respond>.",
                raw,
            )
        }
        if (name.isEmpty()) {
            return malformed(
                "Tool tag is missing a name. Legal tools: ${legal(allowedTools)}.",
                raw,
            )
        }
        if (name !in allowedTools) {
            return malformed(
                "Unknown tool \"$name\". Legal tools: ${legal(allowedTools)}.",
                raw,
            )
        }

        val bodyStart = openEnd + 1
        val closeAt = indexOfTag(raw, TOOL_CLOSE, bodyStart)
        val body = if (closeAt >= 0) {
            raw.substring(bodyStart, closeAt)
        } else {
            val nl = raw.indexOf('\n', bodyStart)
            if (nl >= 0) raw.substring(bodyStart, nl) else raw.substring(bodyStart)
        }

        if (body.length > MAX_ARGS_CHARS) {
            return malformed("Arguments for \"$name\" are too long (${body.length} chars).", raw)
        }
        val args = when (val parsed = parseArgsObject(body)) {
            is ArgsParse.Ok -> parsed.args
            is ArgsParse.Repeated -> return malformed(
                "Argument \"${parsed.key}\" is given twice for \"$name\".",
                raw,
            )
            null -> return malformed("Arguments for \"$name\" are not a JSON object.", raw)
        }

        return ActionParseResult.Parsed(AgentAction.CallTool(name, args))
    }

    /** Reads the `name` attribute off a `<tool ...>` open tag, tolerating quote style. */
````

### 6. Termux: обнаружение и протокол (LI)

**Что интересует:** Константы RUN_COMMAND, callback bundle и проверка установленного приложения/разрешения.

**Реализация у нас:** Нативный Kotlin adapter с probe, явным подключением и описанием доступности. Терминал не должен считаться установленным по умолчанию.

**Приёмка:** Termux отсутствует, permission denied, настроен и готов.

**Происхождение:** [android/src/main/kotlin/dev/localintelligence/android/cloud/sandbox/TermuxProvider.kt, строки 38–95](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/android/src/main/kotlin/dev/localintelligence/android/cloud/sandbox/TermuxProvider.kt#L38-L95); blob `2a833d14cd61003935bba1542574dd7f7473646c`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
internal const val TERMUX_ID: String = "termux"

private const val TERMUX_PACKAGE = "com.termux"
private const val TERMUX_SERVICE = "com.termux.app.RunCommandService"
private const val TERMUX_ACTION = "com.termux.RUN_COMMAND"
private const val TERMUX_PERMISSION = "com.termux.permission.RUN_COMMAND"

/** Termux expands a leading $PREFIX/ in the command path to its own prefix folder. */
private const val TERMUX_SH = "\$PREFIX/bin/sh"
private const val TERMUX_TIMEOUT = "\$PREFIX/bin/timeout"

// RUN_COMMAND_SERVICE extras, exactly as TermuxConstants defines them.
private const val EXTRA_COMMAND_PATH = "com.termux.RUN_COMMAND_PATH"
private const val EXTRA_ARGUMENTS = "com.termux.RUN_COMMAND_ARGUMENTS"
private const val EXTRA_STDIN = "com.termux.RUN_COMMAND_STDIN"
private const val EXTRA_BACKGROUND = "com.termux.RUN_COMMAND_BACKGROUND"
private const val EXTRA_PENDING_INTENT = "pendingIntent"

/** Our own extra on the PendingIntent's intent, so the receiver knows which command finished. */
private const val EXTRA_EXECUTION_ID = "dev.localintelligence.sandbox.execution_id"

// The result bundle, exactly as TermuxConstants defines it.
private const val RESULT_BUNDLE = "result"
private const val RESULT_STDOUT = "stdout"
private const val RESULT_STDOUT_LENGTH = "stdout_original_length"
private const val RESULT_STDERR = "stderr"
private const val RESULT_EXIT_CODE = "exitCode"
private const val RESULT_ERR = "err"
private const val RESULT_ERRMSG = "errmsg"

/** Errno.ERRNO_SUCCESS is Activity.RESULT_OK, which is -1. */
private const val ERR_SUCCESS = -1

/** Reads above this are refused rather than cut: a cut file would look complete to the model. */
private const val MAX_TERMUX_READ_BYTES = 64 * 1024

/** The script that writes stdin to a path, creating its folder. The path is an argument, never spliced in. */
private const val WRITE_SCRIPT = """mkdir -p -- "${'$'}(dirname -- "${'$'}1")" && cat > "${'$'}1""""

/** The script that prints a file, or exits 3 when it is over the read cap. */
private const val READ_SCRIPT =
    """if [ "${'$'}(wc -c < "${'$'}1")" -gt $MAX_TERMUX_READ_BYTES ]; then exit 3; fi; cat -- "${'$'}1""""

/** Whether Termux is installed and this app holds the Termux permission. The tools are offered only then. */
internal fun termuxReady(context: Context): Boolean = termuxInstalled(context) && termuxGranted(context)

private fun termuxInstalled(context: Context): Boolean = try {
    @Suppress("DEPRECATION")
    context.packageManager.getPackageInfo(TERMUX_PACKAGE, 0)
    true
} catch (e: PackageManager.NameNotFoundException) {
    false
}

private fun termuxGranted(context: Context): Boolean =
    context.checkSelfPermission(TERMUX_PERMISSION) == PackageManager.PERMISSION_GRANTED

/** The Termux provider. Built per call from the context; no state is kept between calls. */
````

### 7. Termux: отправка и получение результата (LI)

**Что интересует:** Отправка команды, корреляция callback и разбор результата.

**Реализация у нас:** ExecutorAdapter start/poll/result; ограничение объёма stdout/stderr, таймаут, проверка ID операции. Пользовательский доступ к конкретной рабочей области.

**Приёмка:** Успех, exit≠0, таймаут, отсутствующий callback, обрезанный вывод; не путать принятие команды с завершением.

**Происхождение:** [android/src/main/kotlin/dev/localintelligence/android/cloud/sandbox/TermuxProvider.kt, строки 162–229](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/android/src/main/kotlin/dev/localintelligence/android/cloud/sandbox/TermuxProvider.kt#L162-L229); blob `2a833d14cd61003935bba1542574dd7f7473646c`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    private suspend fun run(path: String, args: List<String>, stdin: String?, waitSeconds: Int): TermuxRun {
        if (!termuxInstalled(context)) {
            throw SandboxFailure(ToolError.Unavailable("termux missing"), "Termux is not installed on this phone.")
        }
        if (!termuxGranted(context)) {
            throw SandboxFailure(
                ToolError.PermissionDenied("termux permission"),
                "Termux will not run commands for this app yet. In Android Settings, open this app's Permissions, " +
                    "then Additional permissions, and turn on Run commands in Termux environment.",
            )
        }
        val id = nextExecutionId.incrementAndGet()
        val waiting = CompletableDeferred<Bundle>()
        TermuxResults.waiting[id] = waiting
        try {
            val receiver = Intent(context, TermuxResultReceiver::class.java).putExtra(EXTRA_EXECUTION_ID, id)
            val flags = PendingIntent.FLAG_ONE_SHOT or
                (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            val pending = PendingIntent.getBroadcast(context, id, receiver, flags)
            val command = Intent(TERMUX_ACTION)
                .setClassName(TERMUX_PACKAGE, TERMUX_SERVICE)
                .putExtra(EXTRA_COMMAND_PATH, path)
                .putExtra(EXTRA_ARGUMENTS, args.toTypedArray())
                .putExtra(EXTRA_BACKGROUND, true)
                .putExtra(EXTRA_PENDING_INTENT, pending)
            if (stdin != null) command.putExtra(EXTRA_STDIN, stdin)
            try {
                context.startService(command)
            } catch (e: Exception) {
                // A background app can be refused a service start on newer Android. Say what to do, not the exception.
                throw SandboxFailure(
                    ToolError.Unavailable("termux start ${e.javaClass.simpleName}"),
                    "Termux could not start the command. Open this app in the foreground and try again.",
                )
            }
            val bundle = withTimeoutOrNull(waitSeconds * 1000L) { waiting.await() }
                ?: throw SandboxFailure(
                    ToolError.Timeout("termux result"),
                    "Termux did not answer within $waitSeconds seconds. The command may still be running in Termux.",
                )
            return parse(bundle)
        } finally {
            TermuxResults.waiting.remove(id)
        }
    }

    private fun parse(bundle: Bundle): TermuxRun {
        val err = bundle.intOf(RESULT_ERR) ?: ERR_SUCCESS
        if (err != ERR_SUCCESS) {
            val reason = bundle.getString(RESULT_ERRMSG).orEmpty().replace(Regex("\\s+"), " ").trim().take(ERROR_CHARS)
            throw SandboxFailure(
                ToolError.Unavailable("termux error $err"),
                "Termux refused or failed to run the command" + (if (reason.isBlank()) "" else ": $reason") +
                    ". Check that allow-external-apps=true is set in ~/.termux/termux.properties.",
            )
        }
        val stdout = bundle.getString(RESULT_STDOUT).orEmpty()
        val originalLength = bundle.intOf(RESULT_STDOUT_LENGTH) ?: stdout.length
        return TermuxRun(
            exitCode = bundle.intOf(RESULT_EXIT_CODE) ?: -1,
            stdout = stdout,
            stderr = bundle.getString(RESULT_STDERR).orEmpty(),
            stdoutCut = originalLength > stdout.length,
        )
    }

    private companion object {
        val nextExecutionId = AtomicInteger(1000)
````

### 8. Поиск установленного приложения (LI)

**Что интересует:** Модель точного, неоднозначного и отсутствующего совпадения имени.

**Реализация у нас:** AppAdapter принимает package ID или однозначный результат; при нескольких кандидатах возвращает список, а не случайный запуск.

**Приёмка:** Две одинаковые подписи, точный package, отсутствующий пакет.

**Происхождение:** [android/src/main/kotlin/dev/localintelligence/android/tools/apps/AppTools.kt, строки 67–180](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/android/src/main/kotlin/dev/localintelligence/android/tools/apps/AppTools.kt#L67-L180); blob `f79e7c188cf322f42568b1b11d95715ce1cd88a8`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
data class AppEntry(
    val packageName: String,
    val label: String,
    /** True when the package declares a MAIN/LAUNCHER activity. */
    val launchable: Boolean,
)

/** The result of resolving a fuzzy app name. */
sealed interface AppMatch {
    /** Exactly one app. [entry] is safe to launch. */
    data class Resolved(val entry: AppEntry) : AppMatch

    /**
     * More than one app fits. Never collapsed to a guess — the caller must surface
     * [candidates] and ask for a package name.
     */
    data class Ambiguous(val query: String, val candidates: List<AppEntry>) : AppMatch

    /** Nothing fits. */
    data class None(val query: String) : AppMatch
}

/**
 * Fuzzy label -> app resolution, as pure functions over a list.
 *
 * Kept pure so the ambiguity rule can be proven without a PackageManager. The scoring
 * is deliberately simple and total: exact match, then prefix, then word-boundary
 * prefix, then substring, then a token-overlap fallback. Every tier is checked for
 * multiplicity, because a tier that matches three apps is ambiguous even if a looser
 * tier would have matched exactly one.
 */
object AppMatcher {

    /** Never show the model more than this many candidates for an ambiguous name. */
    const val MAX_CANDIDATES = 8

    /** Longest query considered; a longer one is a confused model. */
    const val MAX_QUERY_CHARS = 120

    /** A package name is dot-separated lowercase identifiers; this is the whole shape. */
    private val PACKAGE_PATTERN = Regex("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+$")

    fun isPackageName(s: String?): Boolean =
        s != null && s.length <= 255 && PACKAGE_PATTERN.matches(s)

    /**
     * Resolves [query] against [apps].
     *
     * A syntactically valid package name is matched EXACTLY and, if it is not
     * installed, reported as not found — never fuzzy-matched. Falling through to a
     * label search for "com.android.chrome" would find nothing sensible, and a caller
     * who said a package name means it.
     */
    fun match(query: String, apps: List<AppEntry>): AppMatch {
        val q = query.trim()
        if (q.isEmpty()) return AppMatch.None(query)

        if (isPackageName(q)) {
            val exact = apps.filter { it.packageName.equals(q, ignoreCase = true) }
            return when (exact.size) {
                0 -> AppMatch.None(q)
                1 -> AppMatch.Resolved(exact.first())
                // Two rows with one package name cannot happen from a real
                // PackageManager, but a duplicated entry must not pick arbitrarily.
                else -> AppMatch.Ambiguous(q, exact.take(MAX_CANDIDATES))
            }
        }

        val lower = q.lowercase(Locale.ROOT)

        val exactLabel = apps.filter { it.label.trim().lowercase(Locale.ROOT) == lower }
        if (exactLabel.size == 1) return AppMatch.Resolved(exactLabel.first())
        if (exactLabel.size > 1) return AppMatch.Ambiguous(q, exactLabel.take(MAX_CANDIDATES))

        val prefix = apps.filter { it.label.trim().lowercase(Locale.ROOT).startsWith(lower) }
        if (prefix.size == 1) return AppMatch.Resolved(prefix.first())
        if (prefix.size > 1) return AppMatch.Ambiguous(q, prefix.take(MAX_CANDIDATES))

        // A match at a word boundary ("maps" -> "Google Maps") outranks a match
        // buried mid-word ("maps" -> "Heatmaps"), so it is checked first.
        val wordPrefix = apps.filter { candidate ->
            val label = candidate.label.lowercase(Locale.ROOT)
            label.startsWith(lower) || label.contains(" $lower")
        }
        if (wordPrefix.size == 1) return AppMatch.Resolved(wordPrefix.first())
        if (wordPrefix.size > 1) return AppMatch.Ambiguous(q, wordPrefix.take(MAX_CANDIDATES))

        val contains = apps.filter { it.label.lowercase(Locale.ROOT).contains(lower) }
        if (contains.size == 1) return AppMatch.Resolved(contains.first())
        if (contains.size > 1) return AppMatch.Ambiguous(q, contains.take(MAX_CANDIDATES))

        // Last resort: every query token must appear somewhere in the label. This is
        // what makes "play music" find "Google Play Music" without an embedding.
        val tokens = lower.split(Regex("\\s+")).filter { it.length > 1 }
        if (tokens.isNotEmpty()) {
            val overlap = apps.filter { candidate ->
                val label = candidate.label.lowercase(Locale.ROOT)
                tokens.all { label.contains(it) }
            }
            if (overlap.size == 1) return AppMatch.Resolved(overlap.first())
            if (overlap.size > 1) return AppMatch.Ambiguous(q, overlap.take(MAX_CANDIDATES))
        }

        return AppMatch.None(q)
    }

    /**
     * The observation for an ambiguous match. States the count, names every candidate
     * with its package, and gives the exact next call to make.
     *
     * This string is the model's only chance to recover. It must not pick a candidate
     * for the user: the list order is PackageManager's, not a preference, and apps.open
     * is not confirmed, so a retry with a guessed package opens the wrong app silently.
     */
````

### 9. Действия по снимку интерфейса (LI)

**Что интересует:** Чтение экрана и адресация элементов, scoped tap/long press.

**Реализация у нас:** Native ScreenAdapter: снимок с идентификатором и package, ограниченный набор действий, повторная проверка текущего приложения и состояния после действия.

**Приёмка:** Тестовый калькулятор; устаревший снимок, смена foreground, неоднозначный элемент, отключённый сервис.

**Происхождение:** [app/src/full/kotlin/dev/localintelligence/app/screen/ScreenTools.kt, строки 111–153](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/app/src/full/kotlin/dev/localintelligence/app/screen/ScreenTools.kt#L111-L153); blob `735fedfcdda420bd24357728baa989fad17e88ae`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
private class ScreenReadTool : ScreenTool("screen.read") {
    override suspend fun execute(args: ToolArgs, context: ToolContext): ToolResult {
        val svc = service() ?: return fail(NOT_ON, ToolError.Unavailable("accessibility service not connected"))
        ScreenRun.begin()
        val snapshot = svc.read()
            ?: return fail(
                "There is no app window to read yet. Call screen.wait, then screen.read again.",
                ToolError.Unavailable("no active window"),
            )
        return ok(ScreenTree.render(snapshot))
    }
}

private class ScreenTapTool : ScreenTool("screen.tap") {
    override suspend fun screenScope(args: ToolArgs): ScreenScope? = resolveIndex(args)?.scope()

    override suspend fun execute(args: ToolArgs, context: ToolContext): ToolResult {
        val svc = service() ?: return fail(NOT_ON, ToolError.Unavailable("accessibility service not connected"))
        val index = intArg(args, "index")
        val target = svc.resolve(index ?: 0) ?: return missingItem(index)
        ScreenRun.begin()
        if (!svc.tap(target)) {
            return fail("Could not tap ${itemLabel(target)}. Call screen.read again to see the screen.", ToolError.Internal("tap refused"))
        }
        return ok("Tapped ${itemLabel(target)} in ${target.appLabel}. Call screen.read to see the result.")
    }
}

private class ScreenLongPressTool : ScreenTool("screen.long_press") {
    override suspend fun screenScope(args: ToolArgs): ScreenScope? = resolveIndex(args)?.scope()

    override suspend fun execute(args: ToolArgs, context: ToolContext): ToolResult {
        val svc = service() ?: return fail(NOT_ON, ToolError.Unavailable("accessibility service not connected"))
        val index = intArg(args, "index")
        val target = svc.resolve(index ?: 0) ?: return missingItem(index)
        ScreenRun.begin()
        if (!svc.longPress(target)) {
            return fail("Could not long-press ${itemLabel(target)}. Call screen.read again.", ToolError.Internal("long press refused"))
        }
        return ok("Long-pressed ${itemLabel(target)} in ${target.appLabel}.")
    }
}

````

## Лицензии PocketPal и LocalIntelligence

Исходные фрагменты сохраняют свои лицензии; лицензия PocketPal не переопределяет условия третьих сторон. Тексты ниже включены полностью, без изменений. У LI корневые NOTICE/NOTICE.txt не найдены; это не подтверждает отсутствие иных уведомлений в репозитории и зависимостях. Перед распространением производного кода проверить их отдельно.

### a-ghorbani/pocketpal-ai — [LICENSE](https://github.com/a-ghorbani/pocketpal-ai/blob/d6058acc32e9bcadb7f3549129e9304a7586c21a/LICENSE)

````text
MIT License

Copyright (c) 2024 Asghar Ghorbani

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

````

### riceharvest/LocalIntelligence — [LICENSE](https://github.com/riceharvest/LocalIntelligence/blob/f7f9d9fcfe63a73050e83618e89b2ec1691b35f0/LICENSE)

````text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this
      License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   Copyright 2026 PiDroid contributors

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

````


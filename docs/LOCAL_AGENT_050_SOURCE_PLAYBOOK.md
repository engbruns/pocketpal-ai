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


## Aether, Open Jarvis, AutoPie: механизмы и дословные выдержки

### 10. Абстракция файловой системы (AE)

**Что интересует:** Единый интерфейс для обычных файлов и SAF document tree.

**Реализация у нас:** Нативный WorkspaceAdapter с root ID, persisted URI grant, типизированными операциями и потоковой передачей бинарных данных.

**Приёмка:** Read-only root, URI revoked, traversal, одноимённые файлы.

**Происхождение:** [app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt, строки 13–65](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt#L13-L65); blob `8e5171e0a7ce9dead894e8e38fb148aebc62fd83`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
interface WorkspaceFs {
    /** Human-readable location shown in the UI and the system prompt. */
    val displayPath: String

    /** Real directory usable as a shell cwd, or null for SAF workspaces. */
    val shellRoot: File?

    val isSaf: Boolean

    /** Resolve [path] (relative to the root) into a node. Throws on escape. */
    fun resolve(path: String): FsNode

    fun walk(path: String): Sequence<FsNode>
}

interface FsNode {
    val relPath: String
    val name: String
    val exists: Boolean
    val isDirectory: Boolean
    val isFile: Boolean
    val length: Long
    val fileType: String get() = when { isDirectory -> "directory"; isFile -> "file"; else -> "special" }

    fun list(): List<FsNode>
    fun readText(): String
    /** Writes content, creating the file and parent directories as needed. */
    fun writeText(content: String)

    /** Creates a directory at this node (including parents). */
    fun mkdirs()

    /** Deletes this node (recursively for directories). Returns success. */
    fun delete(): Boolean

    /** Renames/moves this node to [newName] within the same parent. */
    fun renameTo(newName: String): Boolean

    /** Opens an InputStream for reading raw bytes if this node is a file. */
    fun openInputStream(): java.io.InputStream?

    /** Checks whether the file is binary (non-UTF8 or contains NUL bytes). */
    fun isBinary(): Boolean

    /** Writes raw bytes to this file node, creating parent directories as needed. */
    fun writeBytes(data: ByteArray)
    fun writeFrom(input: java.io.InputStream) = writeBytes(input.readBytes())

    /** Creates a new empty file [name] inside this (directory) node. */
    fun createFile(name: String): FsNode

    /** Creates a new directory [name] inside this (directory) node. */
    fun createDir(name: String): FsNode
````

### 11. Атомарная запись локального файла (AE)

**Что интересует:** Потоковая запись и замена файла.

**Реализация у нас:** Для app-private storage применять staging и commit; SAF имеет другую семантику, не обещать атомарность там, где провайдер её не поддерживает. Journal и проверка результата.

**Приёмка:** Сбой во время записи, сохранение оригинала, переполненное хранилище.

**Происхождение:** [app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt, строки 190–219](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt#L190-L219); blob `8e5171e0a7ce9dead894e8e38fb148aebc62fd83`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    override fun writeBytes(data: ByteArray) = atomicWrite { it.write(data) }

    override fun writeFrom(input: java.io.InputStream) = atomicWrite { input.copyTo(it) }

    private fun atomicWrite(write: (java.io.OutputStream) -> Unit) {
        if (isDirectory) throw ToolFailure("Cannot write file '$relPath': is a directory")
        if (exists && !isFile) throw ToolFailure("Cannot write '$relPath': special files are not supported")
        if (exists && !java.nio.file.Files.isWritable(file.toPath())) throw ToolFailure("Cannot write '$relPath': permission denied")
        var temporary: java.nio.file.Path? = null
        try {
            // Resolve an existing symlink to keep editing its target rather than replacing the link.
            val target = file.canonicalFile.toPath()
            java.nio.file.Files.createDirectories(target.parent)
            val permissions = if (exists) runCatching { java.nio.file.Files.getPosixFilePermissions(target) }.getOrNull() else null
            temporary = java.nio.file.Files.createTempFile(target.parent, ".aether-write-", ".tmp")
            java.io.FileOutputStream(temporary.toFile()).use { fos ->
                write(fos)
                fos.flush()
                fos.fd.sync()
            }
            if (permissions != null) java.nio.file.Files.setPosixFilePermissions(temporary, permissions)
            java.nio.file.Files.move(temporary, target, java.nio.file.StandardCopyOption.ATOMIC_MOVE,
                java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        } catch (e: Exception) {
            throw fileFailure("write", e)
        } finally {
            temporary?.let { runCatching { java.nio.file.Files.deleteIfExists(it) } }
        }
    }

````

### 12. SAF разрешение путей (AE)

**Что интересует:** Разрешение пути внутри document tree.

**Реализация у нас:** Проверять root и каждый сегмент пути; не конвертировать произвольные content URI в shell path. Для внешнего executor отдельное staging.

**Приёмка:** Недоступная директория, ../, отмена доступа, отсутствующий файл.

**Происхождение:** [app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt, строки 314–346](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/workspace/WorkspaceFs.kt#L314-L346); blob `8e5171e0a7ce9dead894e8e38fb148aebc62fd83`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
class SafFs(
    private val context: Context,
    val treeUri: Uri,
) : WorkspaceFs {
    private val root: DocumentFile? = DocumentFile.fromTreeUri(context, treeUri)

    override val displayPath: String =
        root?.name?.let { "$it (picked folder)" } ?: treeUri.lastPathSegment ?: "picked folder"
    override val shellRoot: File? = null
    override val isSaf = true

    private fun requireRoot(): DocumentFile =
        root?.takeIf { it.canWrite() }
            ?: throw ToolFailure("The picked workspace folder is no longer accessible. Choose it again in Settings.")

    override fun resolve(path: String): FsNode {
        val rootDoc = requireRoot()
        val segments = path.split('/', '\\')
            .filter { it.isNotBlank() && it != "." }
        if (segments.any { it == ".." }) {
            throw ToolFailure("Path is outside the workspace and was blocked: $path")
        }
        var current = rootDoc
        var consumed = 0
        for (segment in segments) {
            val next = current.findFile(segment)
            if (next == null) break
            current = next
            consumed++
        }
        return SafFsNode(context, current, segments.drop(consumed), segments)
    }

````

### 13. Проверки после изменения (AE)

**Что интересует:** Проверка команд и инвалидирование ранее успешных результатов.

**Реализация у нас:** Хранить receipt с revision/hash области; изменение инвалидирует связанные проверки; structured evidence вместо эвристики по stdout.

**Приёмка:** Тест прошёл → файл изменён → STALE; повторная проверка обновляет статус.

**Происхождение:** [app/src/main/java/com/aether/app/agent/VerificationEvidence.kt, строки 10–47](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/agent/VerificationEvidence.kt#L10-L47); blob `83ad2bf36c7041ed1a6004808ca31f513b9de453`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
internal enum class CheckStatus { PASSED, FAILED, UNKNOWN, STALE }
internal data class VerificationCheck(val command: String, val status: CheckStatus)

internal object VerificationEvidence {
    private val checkCommand = Regex("^(?:(?:\\./)?gradlew?|mvnw?|npm|pnpm|yarn|bun|pytest|python3?|cargo|go|make|npx)\\s+", RegexOption.IGNORE_CASE)
    private val checkTask = Regex("(?:^|[\\s:])(?:test\\w*|check\\w*|lint\\w*|build|assemble\\w*|verify|typecheck|tsc|pytest)(?:$|[\\s:])", RegexOption.IGNORE_CASE)
    private val edits = setOf("write_file", "edit_file", "multi_edit", "apply_patch", "move_file", "delete_file", "shell_background", "device_owner_shell", "task", "git_checkout", "git_pull", "create_dir")
    private val exit = Regex("(?m)^exit code: (-?\\d+)\\s*$")

    fun collect(messages: List<ChatMessage>): List<VerificationCheck> {
        val calls = messages.filter { it.role == Role.ASSISTANT && it.toolCallId == null }
            .flatMap { it.toolCalls }.associateBy { it.id }
        val checks = linkedMapOf<String, VerificationCheck>()
        fun invalidate() { checks.replaceAll { _, check -> if (check.status == CheckStatus.PASSED) check.copy(status = CheckStatus.STALE) else check } }
        for (message in messages) {
            if (message.role != Role.TOOL) continue
            val call = calls[message.toolCallId] ?: continue
            if (call.name in edits && !message.isError) invalidate()
            if (call.name != "shell") continue
            val command = runCatching {
                Json.parseToJsonElement(call.argumentsJson).jsonObject["command"]?.jsonPrimitive?.contentOrNull
            }.getOrNull()?.trim() ?: continue
            val simple = command.substringAfterLast("&&").trim().replace(Regex("""['"]([A-Za-z0-9:_-]+)['"]"""), "$1")
            val isCheck = !command.contains(Regex("[|;`\\n\\r]|\\$\\(")) &&
                !command.contains(Regex("(?:^|\\s)(?:echo|printf)(?:\\s|$)")) &&
                checkCommand.containsMatchIn(simple) && checkTask.containsMatchIn(simple)
            if (!isCheck) { if (!message.isError) invalidate(); continue }
            val code = exit.find(message.text)?.groupValues?.get(1)?.toIntOrNull()
            val status = when {
                message.isError || (code != null && code != 0) -> CheckStatus.FAILED
                code == 0 -> CheckStatus.PASSED
                else -> CheckStatus.UNKNOWN
            }
            checks[command] = VerificationCheck(command, status)
        }
        return checks.values.toList()
    }
}
````

### 14. Состояние фоновой задачи (AE)

**Что интересует:** Живое состояние задачи отдельно от экрана.

**Реализация у нас:** Application-scoped RunManager, durable checkpoints, единый журнал и отмена. Native foreground service лишь когда разрешён Android; неопределённые эффекты не повторять автоматически.

**Приёмка:** Переход между чатами, отмена, гибель процесса, восстановление незавершённого шага.

**Происхождение:** [app/src/main/java/com/aether/app/agent/RunManager.kt, строки 81–118](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/agent/RunManager.kt#L81-L118); blob `5361d0bc7df1b8a0e34c714382791675f91c6c26`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    data class LiveRunState(
        val sessionId: String,
        val running: Boolean = false,
        val cancelled: Boolean = false,
        val turnId: String? = null,
        val streamingText: String? = null,
        val streamingThinking: String? = null,
        /** Id of the message currently streaming; the commit writes the row under this same id. */
        val liveMessageId: String? = null,
        /** Id of the most recently committed assistant message, for the UI's live→committed handoff. */
        val lastCommittedId: String? = null,
        val runningCalls: List<ToolCallData> = emptyList(),
        val codeDrafts: Map<String, LiveCodeDraft> = emptyMap(),
        val packageProgress: Map<String, com.aether.app.data.env.PackageInstallStatus> = emptyMap(),
        val pendingApproval: ApprovalRequest? = null,
        val pendingQuestion: QuestionRequest? = null,
        /** When the open question continues by itself, or null while no countdown runs. */
        val questionAutoAt: Long? = null,
        val pendingEnvironment: EnvironmentRequest? = null,
        val installingEnvironment: EnvironmentRequest? = null,
        val currentToolAction: String? = null,
        /** Live progress lines per running subagent (task tool), newest last. */
        val subagentSteps: Map<String, List<String>> = emptyMap(),
        val error: String? = null,
        /** Transient "Retrying in Ns…" status while the engine backs off. */
        val retryStatus: String? = null,
        val thinkingTiming: ThinkingTiming = ThinkingTiming(),
        val reasoningTokens: Int? = null,
        /** Wall-clock start of the current turn; drives the unified live thinking+tools timer. */
        val turnStartedAt: Long? = null,
        val queuedMessage: String? = null,
        val pendingPlan: String? = null,
        val estimate: ContextEstimate? = null,
        /** While a compaction is in flight ("Context near 90K, summarizing…"). */
        val compactionNote: String? = null,
    )

    /** Pending streamed deltas, published to the UI at frame cadence by the flusher. */
````

### 15. Порог сжатия контекста (AE)

**Что интересует:** Разбор порога и расчёт безопасного объёма контекста.

**Реализация у нас:** Дополнить текущую память 0.2.2: учёт фактических токенов, резерв ответа, pruning до semantic compaction, архив результатов с указателями.

**Приёмка:** 2k/4k/8k, длинные результаты, сохранение исходной задачи и последних сообщений.

**Происхождение:** [app/src/main/java/com/aether/app/agent/AutoCompaction.kt, строки 6–42](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/agent/AutoCompaction.kt#L6-L42); blob `9b65dfc0691bb7429716c2ca290639f47eef8001`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
internal object AutoCompaction {
    private val amount = Regex("""([0-9]+(?:\.[0-9]+)?)\s*(k|m|thousand|million)?(?:\s*tokens?)?""", RegexOption.IGNORE_CASE)

    /** Exact decimal conversion avoids rounding, overflow and locale-dependent suffixes. */
    fun parse(value: String): Int? {
        if (value.trim().equals("auto", ignoreCase = true)) return 0
        val match = amount.matchEntire(value.trim()) ?: return null
        val multiplier = when (match.groupValues[2].lowercase()) {
            "k", "thousand" -> 1_000
            "m", "million" -> 1_000_000
            else -> 1
        }
        return runCatching {
            BigDecimal(match.groupValues[1]).multiply(BigDecimal(multiplier)).intValueExact()
                .takeIf { it >= 1_024 }
        }.getOrNull()
    }

    /**
     * Why compaction is starting below the configured value, or null when it is
     * not. The window can be smaller than the setting suggests: a self-hosted
     * server splits its context between parallel slots, and a model list or an
     * earlier rejection can name a smaller window.
     */
    fun loweredNotice(configured: Int, threshold: Int, contextLimit: Int): String? {
        if (configured <= 0 || threshold >= configured) return null
        val f = java.text.NumberFormat.getIntegerInstance(java.util.Locale.ROOT)
        return "Auto compact is set to ${f.format(configured)} tokens, but this model can take " +
            "${f.format(contextLimit)} tokens per request here, so Code compacts at ${f.format(threshold)} " +
            "to leave room for the reply. For a self-hosted server, start it with a larger context " +
            "or fewer parallel slots to compact later."
    }

    fun threshold(configured: Int, contextLimit: Int, outputTokens: Int): Int =
        if (configured <= 0) (contextLimit * 0.8).toInt().coerceAtLeast(1)
        else minOf(configured, ChatContextPolicy.compactAt(contextLimit, outputTokens)).coerceAtLeast(1)
}
````

### 16. Skills: frontmatter (AE)

**Что интересует:** Разбор обязательных метаданных skill и тела инструкций.

**Реализация у нас:** Импорт SKILL.md, валидируемый manifest, выборочная загрузка, ссылки только в пределах разрешённой директории. Не считать skill полномочием.

**Приёмка:** Неправильный YAML, дубликат имени, большие инструкции, неизвестные поля.

**Происхождение:** [app/src/main/java/com/aether/app/skills/SkillParser.kt, строки 5–51](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/skills/SkillParser.kt#L5-L51); blob `fc1f4c4d5903c0e0f044b45efa0542bdb956d588`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    fun parse(raw: String): ParsedSkill {
        val text = raw.replace("\r\n", "\n").trimStart('\uFEFF')
        if (!text.startsWith("---")) {
            throw SkillParseException("Skill must start with YAML frontmatter (---).")
        }
        val rest = text.removePrefix("---")
        val close = rest.indexOf("\n---")
        if (close < 0) {
            throw SkillParseException("Frontmatter is not closed with ---.")
        }
        val yaml = rest.substring(0, close).trim()
        val body = rest.substring(close + 4).trim()
        if (body.isEmpty()) {
            throw SkillParseException("Skill body is empty.")
        }

        val fields = parseSimpleYaml(yaml)
        val name = fields["name"]?.trim().orEmpty()
        val description = fields["description"]?.trim().orEmpty()
        val category = fields["category"]?.trim()?.ifBlank { null } ?: "general"

        if (name.isEmpty()) throw SkillParseException("Missing required field: name.")
        if (".." in name || name.contains('/') || name.contains('\\')) {
            throw SkillParseException("Skill name cannot contain path separators or ..")
        }
        if (!ParsedSkill.NAME_REGEX.matches(name) || name.length > ParsedSkill.MAX_NAME) {
            throw SkillParseException(
                "Skill name must be lowercase letters, digits, and hyphens (max ${ParsedSkill.MAX_NAME}).",
            )
        }
        if (description.isEmpty()) throw SkillParseException("Missing required field: description.")

        return ParsedSkill(
            name = name,
            description = description,
            category = category.ifBlank { "general" },
            body = body,
            raw = text.trimEnd() + "\n",
            fields = fields,
        )
    }

    /**
     * Reads a skill written for another Aether app without touching its file. A missing or invalid name falls back to
     * [folderName], a missing description to the first paragraph, and the other frontmatter fields are kept.
     * The returned [ParsedSkill.raw] is the corrected text, held in memory only.
     */
````

### 17. Hooks: события (AE)

**Что интересует:** Имена событий жизненного цикла.

**Реализация у нас:** Своя типизированная шина событий; в alpha декларативные hooks, ограниченные по времени и объёму. Они не повышают разрешения и не исполняют скачанный код автоматически.

**Приёмка:** before/after tool, ошибка hook, timeout, отсутствие расширения scope.

**Происхождение:** [app/src/main/java/com/aether/app/config/PluginHooks.kt, строки 17–43](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/config/PluginHooks.kt#L17-L43); blob `ff75b2071648203785b6cdac3d85547da9e89a68`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
object HookEvents {
    const val SESSION_START = "session.start"
    const val MESSAGE = "message.received"
    const val PROMPT = "prompt.before"
    const val TOOL_BEFORE = "tool.before"
    const val TOOL_AFTER = "tool.after"
    const val TOOL_FAILED = "tool.failed"
    const val PERMISSION = "permission.request"
    const val NOTIFICATION = "notification"
    const val STOP = "stop"
    const val SUBAGENT_START = "subagent.start"
    const val SUBAGENT_STOP = "subagent.stop"
    const val COMPACT = "compact.before"
    const val SESSION_END = "session.end"
    val all = setOf(SESSION_START, MESSAGE, PROMPT, TOOL_BEFORE, TOOL_AFTER, TOOL_FAILED, PERMISSION, NOTIFICATION, STOP,
        SUBAGENT_START, SUBAGENT_STOP, COMPACT, SESSION_END)
    /** Claude Code names first, then Gemini CLI names. */
    val external = mapOf("SessionStart" to SESSION_START, "UserPromptSubmit" to MESSAGE, "PreToolUse" to TOOL_BEFORE,
        "PostToolUse" to TOOL_AFTER, "PostToolUseFailure" to TOOL_FAILED, "PermissionRequest" to PERMISSION, "Notification" to NOTIFICATION,
        "Stop" to STOP, "SubagentStart" to SUBAGENT_START, "SubagentStop" to SUBAGENT_STOP, "PreCompact" to COMPACT, "SessionEnd" to SESSION_END,
        "BeforeTool" to TOOL_BEFORE, "AfterTool" to TOOL_AFTER, "BeforeAgent" to MESSAGE, "AfterAgent" to STOP, "PreCompress" to COMPACT)
    /** The Claude Code name a command hook sees in hook_event_name. */
    val claudeName = mapOf(SESSION_START to "SessionStart", MESSAGE to "UserPromptSubmit", PROMPT to "UserPromptSubmit", TOOL_BEFORE to "PreToolUse",
        TOOL_AFTER to "PostToolUse", TOOL_FAILED to "PostToolUseFailure", PERMISSION to "PermissionRequest", NOTIFICATION to "Notification",
        STOP to "Stop", SUBAGENT_START to "SubagentStart", SUBAGENT_STOP to "SubagentStop", COMPACT to "PreCompact", SESSION_END to "SessionEnd")
    /** Hooks installed before these events existed recorded Stop and SubagentStop as session.end; their source name still tells them apart. */
    fun of(event: String, source: String): String? = external[source] ?: event.takeIf { it in all }
````

### 18. Субагенты (AE)

**Что интересует:** Модель записи дочернего запуска и отчёт.

**Реализация у нас:** В alpha последовательные planner/executor/reviewer, общий бюджет, наследуемые scope, bounded depth, отдельные child receipts. Конкурентность только после RAM-тестов.

**Приёмка:** Отмена родителя, failed child, общий бюджет, запрет повышения полномочий.

**Происхождение:** [app/src/main/java/com/aether/app/agent/SubagentRuns.kt, строки 27–56](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/agent/SubagentRuns.kt#L27-L56); blob `3d942a118dce3c29feb9a3dfd7395bf19ef77c65`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
data class SubagentRun(
    val sessionId: String,
    val turnId: String,
    val call: ToolCallData,
    val name: String,
    val prompt: String,
    val model: String,
    val providerId: String,
    val background: Boolean,
    val workspacePaths: List<String> = emptyList(),
    val status: SubagentStatus = SubagentStatus.QUEUED,
    val createdAt: Long = System.currentTimeMillis(),
    val startedAt: Long? = null,
    val finishedAt: Long? = null,
    val steps: List<String> = emptyList(),
    val preview: String = "",
    val output: String = "",
    val delivered: Boolean = false,
) {
    val id: String get() = call.id
    fun report(): String = buildString {
        append(name).append(" [").append(id).append("]: ").append(status.name.lowercase())
        append("\nTask: ").append(prompt.take(1000))
        steps.lastOrNull()?.let { append("\nLatest activity: ").append(it) }
        if (output.isNotBlank()) append("\nResult:\n").append(output.take(16000))
        else if (preview.isNotBlank()) append("\nVisible update: ").append(preview)
    }
}

/** Application-owned jobs. No ViewModel, producer flow or screen owns a background job. */
````

### 19. Модельный провайдер (AE)

**Что интересует:** Потоковые события текста, инструментов, usage и завершения.

**Реализация у нас:** Единый ModelProvider поверх llama.rn и явно настроенного OpenAI-compatible endpoint. Ключи в защищённом storage, никакого тихого перехода в облако.

**Приёмка:** Streaming, cancellation, invalid key, disconnect, usage отсутствует.

**Происхождение:** [app/src/main/java/com/aether/app/llm/Llm.kt, строки 122–165](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/app/src/main/java/com/aether/app/llm/Llm.kt#L122-L165); blob `30d408406e0ae22536948f4fd0342569726202f6`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
sealed interface StreamEvent {
    data class TextDelta(val text: String) : StreamEvent
    data class ThinkingDelta(val text: String) : StreamEvent
    data class ResponseState(val state: com.aether.app.core.ProviderMessageState) : StreamEvent
    /** Request configuration, not model output. A retry can replace it before any output arrives. */
    data class ThinkingConfigured(val label: String) : StreamEvent
    /** Display-only argument fragments. These never authorize or execute a tool. */
    data class ToolCallDelta(val id: String, val name: String, val arguments: String, val replace: Boolean = false) : StreamEvent
    data class ToolCallReady(val call: ToolCallData) : StreamEvent
    data class ToolCallBatch(val calls: List<ToolCallData>) : StreamEvent
    data class Batch(val events: List<StreamEvent>) : StreamEvent

    /**
     * One per request, emitted once the final counts are known.
     *
     * [inputTokens] is the TOTAL prompt size, uncached input + tokens served
     * from the cache + tokens written to the cache, so the cache hit rate is
     * simply `cachedInputTokens / inputTokens` for every provider.
     * [cachedInputTokens] counts cache reads only; [cacheWriteTokens]
     * (Anthropic) are billed at the 1.25x write premium and are reported
     * separately for honest cost math.
     */
    data class Usage(
        val inputTokens: Int,
        val outputTokens: Int,
        val cachedInputTokens: Int = 0,
        val cacheWriteTokens: Int = 0,
        val cacheReported: Boolean = false,
        val reasoningTokens: Int? = null,
    ) : StreamEvent
    /** [code] is the provider's error status, even when the SSE HTTP response is 200. */
    data class Failure(val message: String, val code: Int? = null, val errorCode: String? = null,
        val retryable: Boolean? = null, val retryAfterSeconds: Long? = null) : StreamEvent
    /** A consented account/model change before any response output. */
    data class ProviderChanged(val config: ProviderConfig, val reason: String, val persistSelection: Boolean = true) : StreamEvent
    data class Retrying(val attempt: Int, val delayMs: Long, val reason: String) : StreamEvent

    /**
     * Emitted once per request when the stream terminates. [finishReason] is
     * the provider's raw termination code, "stop", "length", "tool_calls",
     * Anthropic's "max_tokens"/"end_turn"/"tool_use", Gemini's "STOP"/
     * "MAX_TOKENS", or null when the server never reported one.
     */
    data class Done(val finishReason: String? = null) : StreamEvent
````

### 20. Android Accessibility: базовые действия (OJ)

**Что интересует:** Поиск элемента, действие над текстом, системная навигация.

**Реализация у нас:** Не переносить fuzzy-first и непроверенный success. Использовать явно разрешённое приложение, однозначный snapshot target, проверку результата; системные разрешения/платежи подтверждает пользователь.

**Приёмка:** Калькулятор, дубликаты текста, поле ввода, неактивный сервис.

**Происхождение:** [app/src/main/java/com/openjarvis/accessibility/JarvisAccessibilityService.kt, строки 66–97](https://github.com/tokenarc/open-jarvis/blob/04873998933830ce582018fe4664ebce5ec64d2f/app/src/main/java/com/openjarvis/accessibility/JarvisAccessibilityService.kt#L66-L97); blob `ad8800b7afab54594e4bfac4af685cf86085fded`; MIT. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````kotlin
    fun tapByText(text: String): Boolean {
        val rootNode = rootInActiveWindow ?: return false
        val node = findNodeByText(rootNode, text)
        if (node != null) {
            val result = node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            node.recycle()
            rootNode.recycle()
            return result
        }
        rootNode.recycle()
        return false
    }

    fun typeText(text: String): Boolean {
        val rootNode = rootInActiveWindow ?: return false
        val focused = rootNode.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        if (focused != null) {
            val arguments = android.os.Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
            }
            val result = focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, arguments)
            focused.recycle()
            rootNode.recycle()
            return result
        }
        rootNode.recycle()
        return false
    }

    fun pressBack() = performGlobalAction(GLOBAL_ACTION_BACK)
    fun pressHome() = performGlobalAction(GLOBAL_ACTION_HOME)
    fun pressRecents() = performGlobalAction(GLOBAL_ACTION_RECENTS)
````

### 21. Внешний вызов готового сценария (AP)

**Что интересует:** Документированный контракт вызова готового commandId из другого приложения.

**Реализация у нас:** Отдельный AutoPieAdapter; импорт/выбор пользовательского recipe, корреляция result и process ID, проверка log URI; внешний UI и подтверждения сохраняются.

**Приёмка:** Нет AutoPie, неизвестный commandId, отказ, синхронное и асинхронное завершение, чтение доступного лога.

**Происхождение:** [README.md, строки 703–744](https://github.com/cryptrr/AutoPie/blob/456e233b679e951010c9bbc2a829b467fdcc0f20/README.md#L703-L744); blob `858c6c95982b5786fc9b3f597b1e67072f2ae7f1`; Apache-2.0. Дословная неизменённая выдержка, может быть неполной и зависеть от окружающего кода. Не является готовым патчем.

````markdown
## Run AutoPie commands from another app

Other apps can open AutoPie's command dialog with an explicit intent. The user is always shown AutoPie's UI before an external app can run a command.

```kt
@Composable
fun RunAutoPieCommandButton() {
    val context = LocalContext.current

    val intent = Intent(Intent.ACTION_MAIN).apply {
        component = ComponentName(
            "com.autopi",
            "com.autopi.DirectCommandActivity"
        )
        putExtra("commandId", "autopie.yt-dlp-downloader")
        putExtra("input", "https://example.com/video")
        putExtra("async", true)
        flags = Intent.FLAG_ACTIVITY_NEW_TASK
    }

    Button(onClick = {
        runCatching { context.startActivity(intent) }
            .onFailure { Log.e("AutoPie", "Unable to open AutoPie", it) }
    }) {
        Text("Run with AutoPie")
    }
}
```

Intent extras:

| Extra | Meaning |
| --- | --- |
| `commandId` | Required command ID or display name. |
| `input` | Optional text or URL input. |
| `async` | Defaults to `true`. A regular command can return as soon as it starts; `false` waits for completion. Multistage workflows return after their final step. |
| `processId` | Optional non-negative process ID supplied by the caller. |

When launched for a result, AutoPie returns `status` (`running`, `ok`, or `failed`), `processId`, and a `logFile` content URI. Use Android's Activity Result API and grant/read URI access as appropriate for your app.

You can also open a command's details in AutoPie and choose **Add to Home Screen** to create a launcher shortcut without writing any Android code.

````

## Locus — функциональные задания для независимой реализации (без исходного кода)

### 22. Динамическое обнаружение инструментов

[ToolDiscovery.kt, строки 188–245](https://github.com/springmusk026/locus/blob/d5e5470e38b24bf0cffa94532e8e2e7fd0fad76c/core/agent/src/main/kotlin/dev/locus/core/agent/ToolDiscovery.kt#L188-L245), [вызов найденного инструмента](https://github.com/springmusk026/locus/blob/d5e5470e38b24bf0cffa94532e8e2e7fd0fad76c/core/agent/src/main/kotlin/dev/locus/core/agent/ToolDiscovery.kt#L332-L427).

Вход: запрос пользователя, список разрешённых capability descriptors. Выход: небольшой ранжированный набор имён, кратких описаний и схем. Поиск по имени, описанию, локализованным ключевым словам. Независимый алгоритм для PocketPal: нормализация слов, совпадение тегов/имён, ранжирование, стабильный tie-break; лимит 5 по умолчанию как проектное решение, настраиваемый. При вызове заново разрешить реальное имя и применить обычную проверку scope. Тесты: русский запрос «обработать фото», неизвестная возможность, выключенный tool, недоступный MCP, конфликт имён, попытка вызова через alias.

### 23. Completion gate и доказательства

[CompletionCheck.kt, строки 85–141](https://github.com/springmusk026/locus/blob/d5e5470e38b24bf0cffa94532e8e2e7fd0fad76c/core/agent/src/main/kotlin/dev/locus/core/agent/CompletionCheck.kt#L85-L141).

Вход: исходная задача, критерии, журнал операций, receipts и revision targets. Выход: VERIFIED, INCOMPLETE, BLOCKED или CANCELLED с причиной. Самостоятельная схема: отделить принятие команды от завершения и подтверждения эффекта; не признавать успех при отсутствующих/устаревших доказательствах; один bounded recovery turn при конкретном устранимом пробеле. Тесты: exit code 1, ожидающий job, устаревшая проверка, отмена пользователем, честное частичное завершение. Бюджет/остановка: лимиты задаёт приложение, а не модель.

## Сквозная интеграция 0.5.0-alpha

- P0: завершить 0.2.2 и phone smoke test; tag baseline. Не менять текущий APK/version metadata до подготовки alpha.
- P1: контракты ToolDescriptor, ToolResult, ModelProvider, ExecutorAdapter, WorkspaceAdapter, RunManager и native ABI handshake. Всё проходит через существующий TalentRegistry.
- P2: SAF/Intents/Termux/AutoPie/Accessibility/USB; Kotlin для платформы, TypeScript для агентной логики. Feature flags и проверка доступности.
- P3: bounded loop, discovery, receipts, context pruning/compaction, checkpoints и пакетные операции. Native callback коррелировать по runId/callId.
- P4: Skills, hooks, cloud provider, роли, MCP. Не создавать конкурирующие хранилища и экраны настроек.
- P5: интерфейс, диагностика, русификация, тесты, одна полная APK 0.5.0-alpha; затем JS-only исправления при совместимой native ABI.

### Открытые вопросы и неподтверждённые механизмы

- Точный путь ToolResultPrune.kt из старого аудита не разрешился (404); в этом справочнике нет выдуманного фрагмента. Дедупликация и архивирование — самостоятельные требования; источник необходимо повторно локализовать.
- MCP, продвинутый scheduler и USB/ESP32 flashing: отдельная интеграция и проверка реальных API/устройства. В рассмотренных материалах готовый универсальный ESP32-конвейер не подтверждён.
- AutoPie — вызов документированного recipe, не доказательство тихого выполнения произвольного скрипта. Проверять реальное поведение.
- Отдельный аудит транзитивных зависимостей, тестов, embedded runtimes и file-level лицензий перед любым будущим переносом. Фрагменты не компилировались и не выполнялись.

## Лицензии Aether, Open Jarvis и AutoPie

Тексты ниже включены полностью, без изменений. У AutoPie корневые NOTICE/NOTICE.txt не найдены; это не подтверждает отсутствие иных уведомлений в репозитории и зависимостях. Перед распространением производного кода проверить их отдельно.

### aether-aiagent/aether — [LICENSE](https://github.com/aether-aiagent/aether/blob/1217dae3280982137410b96eaa38fc17527138d3/LICENSE)

````text
MIT License

Copyright (c) 2026 Sanuu7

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

### tokenarc/open-jarvis — [LICENSE](https://github.com/tokenarc/open-jarvis/blob/04873998933830ce582018fe4664ebce5ec64d2f/LICENSE)

````text
MIT License

Copyright (c) 2024 TokenArc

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
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.
````

### cryptrr/AutoPie — [LICENSE](https://github.com/cryptrr/AutoPie/blob/456e233b679e951010c9bbc2a829b467fdcc0f20/LICENSE)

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
      risks associated with Your exercise of permissions under this License.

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

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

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


## Architectural invariant — universal external execution (user clarification)

Do not create domain-specific runtime talents or embed application substitutes for ESP32, Arduino, STM32, CAD, multimedia, Git or other tasks. Use generic discovery and execution adapters: direct documented API/MCP, Android Intent/launcher, CLI in Termux, user-configured AutoPie recipes, scoped Accessibility, and authorized visual observation when supported. Let the model select and combine these, discover actual installed programs and capabilities, consult documentation or enabled Skills and propose approved installation when necessary. Package visibility, Android sandbox, platform compatibility, OS consent and real output verification remain binding. If a necessary interface or binary is missing, report that dependency; do not pretend desktop applications run natively on Android. Domain procedures belong in optional Skills or examples, not compiled task-specific code. ESP32 is one hardware acceptance scenario alongside unrelated CLI/CAD tasks. Preserve generic USB descriptors/permission and variable-duration execution. No silent installation or permission escalation.

## Дополнение 2026-12-14 — reuse-first: мобильная платформа готовых агентов

**Решение пользователя:** не воспроизводить все компоненты Codex-Agent-Android самостоятельно; изучать, интегрировать и переиспользовать готовые компоненты, сохраняя local-first, облачные модели и возможность подключения настоящих Codex / Claude Code. Это дополнение меняет стратегию будущих интеграций, но не отменяет историческое ограничение REFERENCE ONLY для дословных выдержек выше. Не копировать код непосредственно из этой шпаргалки. Отдельно проверенный MIT/Apache-2.0 компонент разрешено рассматривать для прямого переноса из закреплённого upstream при сохранении лицензии, авторства, NOTICE/описания изменений (где применимо), учёте зависимостей и тестировании. Каждый перенос — отдельная запись provenance (repo, commit, file, license, local modifications, tests). GPL/AGPL — только поведенческий/архитектурный ориентир до отдельного решения по лицензированию; не переносить их реализацию в MIT-only продукт. Подключение стороннего исполняемого приложения не равнозначно копированию его исходников; условия распространения бинарников и использования официальных сервисов проверять отдельно.

### Закреплённые дополнительные источники (проверены 2026-12-14)

| ID | Upstream / pinned revision | License | Приоритет |
|---|---|---|---|
| CA | [imperialshoprj-pixel/Codex-Agent-Android](https://github.com/imperialshoprj-pixel/Codex-Agent-Android/tree/9d77eaf54f4d255b974b65ea8a4b641cb49e0aca) | MIT | Терминал, проекты, редактор, checkpoints, инструменты |
| BR | [BallParkBanter/pocketpal-bray](https://github.com/BallParkBanter/pocketpal-bray/tree/45d0b58b7ff229300767bca06184be4de755016c) | MIT | React Native-совместимый MCP registry, Shizuku |
| AA | [mateuszsury/androidagent](https://github.com/mateuszsury/androidagent/tree/447ae6508d05c7531379afa9c3a29919addeb275) | Apache-2.0 (app; bundled terminal dependencies separately licensed) | Настоящие Codex/Claude CLI, embedded runtime, MCP phone tools, USB |
| MC | [nokryong/mobile-codex](https://github.com/nokryong/mobile-codex/tree/c79d93ad823adf907ea037a072e5b6d723cf9a1d) | GPL-3.0 | Архитектурный/UX ориентир, не донор исходников |
| OC | [anomalyco/opencode](https://github.com/anomalyco/opencode/tree/4fac31bd0e55c9b7226a1445749b9258c0cb1357) | MIT (root; audit dependencies) | Универсальный агентный движок, главный кандидат на внешний runtime |
| DT | [a-ghorbani/pocketpal-dev-team](https://github.com/a-ghorbani/pocketpal-dev-team/tree/fea2f7d96a0b95166de71cd1cbf9fd7d4ec2c54e) | MIT | Разработка самого проекта, intake/architect/implementer/tester; не runtime пользователя |

Метод проверки: метаданные GitHub, выборочные исходники и README, официальная документация. Не сплошной аудит и не результаты реальных испытаний сторонних APK. Не использовать число звёзд и произвольный процент сходства как доказательство качества. Для новых интеграций повторно проверить pinned version, dependency graph, Android ABI и лицензии.

### CA — что изучать и заимствовать

Base: app/src/main/java/com/codex/agent/ в закреплённом CA.
- [AgentOrchestrator.kt](https://github.com/imperialshoprj-pixel/Codex-Agent-Android/blob/9d77eaf54f4d255b974b65ea8a4b641cb49e0aca/app/src/main/java/com/codex/agent/agent/AgentOrchestrator.kt): режим планирования, подтверждение, цикл, resume/checkpoints, контекст, anti-loop. Не переносить prompts, объявляющие отключение защиты, или параллельное исполнение изменяющих операций без независимого контроля.
- [ShellExecutor.kt](https://github.com/imperialshoprj-pixel/Codex-Agent-Android/blob/9d77eaf54f4d255b974b65ea8a4b641cb49e0aca/app/src/main/java/com/codex/agent/shell/ShellExecutor.kt): рабочая папка, stdout/exit/timeout, процессы, Termux. ShellSafetyGuard.kt — дополнительный защитный слой, не полноценная песочница. Не переносить скрытое изменение настроек Termux или выдачу разрешений.
- [WorkspaceRepository.kt](https://github.com/imperialshoprj-pixel/Codex-Agent-Android/blob/9d77eaf54f4d255b974b65ea8a4b641cb49e0aca/app/src/main/java/com/codex/agent/data/repository/WorkspaceRepository.kt): несколько проектов/active workspace. FileExplorerScreen.kt, CodebaseIndex.kt, GitManager.kt, ToolHub.kt, ToolFactory.kt, SubAgent.kt, AgentSwarm.kt, CheckpointDao.kt — кандидаты для следующего подробного аудита, не утверждение готовой совместимости.
- LlmClient.kt — OpenAI-compatible/Anthropic API; текущий встроенный GGUF режим удалён, несмотря на присутствие llama.cpp в дереве. Локальный HTTP endpoint не равен встроенному локальному inference. README заявляет 36 инструментов; все схемы сразу могут перегружать малую модель, использовать выборочный набор. Не копировать специализированные инструменты автоматически. Нужна parity по универсальным пользовательским сценариям, а не буквальное включение всех 36 модулей.

### BR — ближайший совместимый донор
- [McpBridge.ts](https://github.com/BallParkBanter/pocketpal-bray/blob/45d0b58b7ff229300767bca06184be4de755016c/src/services/talents/bray/mcp/McpBridge.ts), McpClient.ts, McpServerStore.ts, McpTalentEngine.ts, mcpApproval.ts, tests: динамические схемы per-tool, allowlist, состояние/кеш серверов. Использовать после проверки collision handling, schema validation, stale permissions, timeout; не разрешать действия только по self-reported readOnlyHint.
- [ShizukuShellModule.kt](https://github.com/BallParkBanter/pocketpal-bray/blob/45d0b58b7ff229300767bca06184be4de755016c/android/app/src/main/java/com/pocketpalai/shizuku/ShizukuShellModule.kt), NativeShizukuShell.ts: опциональный bridge, OS consent, lifecycle, scoped shell, no root assumption. Не делать Shizuku обязательной зависимостью; новый native build потребуется при внедрении bridge.
- Динамические имена mcp_<server>_<tool> должны оставаться под единым gate, включая refusal lock, scope, подтверждение точных аргументов.

### AA — официальный агент как внешний runtime
- README, EmbeddedRuntime.java, RuntimeProcess.java, RuntimeService.java, [McpHost.java](https://github.com/mateuszsury/androidagent/blob/447ae6508d05c7531379afa9c3a29919addeb275/app/src/main/java/dev/mateuszsury/androidagent/McpHost.java), McpServer.java, ToolProviders.java: примеры установки/проверки официальных CLI, запуск/остановка, события, scoped credentials, MCP phone tools и разрешения.
- README указывает Codex CLI 0.162.1 и Claude Code 2.1.296; это заявленные версии на указанной ревизии, не требование использовать именно их и не доказательство работы на OnePlus. Встроенные Linux/Android бинарники и их зависимости проверять отдельно (Apache app license не покрывает всё содержимое). USB/ADB/UART — только отдельные разрешённые capability; не предполагать доступ к private storage других приложений.
- Официальная интеграция Codex: https://developers.openai.com/codex/app-server/ ; Claude: https://platform.claude.com/docs/en/cli-sdks-libraries/overview . Использовать поддерживаемые CLI/SDK, официальный login и условия тарифов; API ключ, подписка, доступ к CLI и entitlement — разные вещи. Не хранить токены в репозитории и не копировать сессионные данные между провайдерами.

### OC — проверка замены собственной агентной обвязки
Документация: https://opencode.ai/docs/models/ , https://opencode.ai/docs/providers/ , https://opencode.ai/docs/permissions/ . Существуют OpenAI-compatible providers, разрешения, tools/MCP, agents/skills, сессии. Android/Termux arm64 runtime, зависимости, память, pause/resume и стабильность с 4B моделью пока не проверены. Не интегрировать весь monorepo в React Native. Сначала отдельный процесс/CLI или server SDK и контрактный адаптер. При невозможности OC на телефоне испытать совместимый runtime или оставить текущий AgentRunner; не делать внешний компьютер обязательным для local-first.

Критическое открытие в текущем PocketPal: docs/local-api-server.md и src/services/localApiServer/chatCompletion.ts на dd5ab38. Уже есть loopback OpenAI-compatible GET /v1/models и POST /v1/chat/completions, SSE, auth, loaded GGUF. Сейчас tools, tool_choice (кроме none), tool role / tool history и multimodal input не поддержаны, max output capped 2048. Не выдавать этот API за готовый agent backend. Первый POC: отдельно от стабильной альфы добавить tool schemas/choice и assistant tool_calls, tool role + id, SSE tool delta aggregation, finish_reason, usage, context budget, cancellation, busy handling; validate all schemas and args. Text API backward compatibility. API только генерирует предложения вызовов, не исполняет их автоматически. Loopback + обязательный сильный ключ для POC, LAN/web-app access off. Внешний агент исполняет лишь в разрешённой disposable workspace, phone MCP через общий policy. Проверить actual loaded llama.rn capability and chat template; bounded context and tool discovery. Верификация no-network локального теста после подготовки окружения. Vision — отдельная веха, не блокер для POC.

### Целевая схема
Один PocketPal UI (чат, model management, project/workspace, journal); сменяемые runtime adapters: local GGUF (legacy AgentRunner fallback / OC candidate), cloud LLM API, official Codex, Claude Code. Общие события, capability catalogue, structured results, approval and cancellation policy. Переключение между агентами только на границе задач/контрольной точки, с явной передачей минимального контекста и разрешениями; никакой автоматической отправки приватных заметок в облако. MCP/SAF/Termux/AutoPie/Accessibility/USB, опциональный Shizuku — универсальные способы доступа, не отдельные приложения внутри агента. Специализированные рабочие процессы (ESP32/STM32/CAD/Obsidian/FFmpeg/APK) через внешние совместимые инструменты и Skills. Не строить несколько конкурирующих реестров или дублировать исполнители. External CLI tools имеют собственный доступ ОС; единая политика требует реального enforcement, а не только prompt. Shell runner нельзя объявлять безопасным, если он обходит root scopes, refusal state или confirmation.

### Модели — сравнительный эксперимент, не гарантии
На OnePlus с 16 GB RAM сохранить Qwen3.5-4B-Q4_0 как baseline. Проверять Qwen2.5-Coder-7B Q4_K_M (~4.4–4.7 GB), Ornith-1.0-9B IQ4_XS (~5.2 GB, model card MIT; https://huggingface.co/ornith-ai/Ornith-1.0-9B), Qwen3.5-9B Q4 (~5–6 GB). Цифры зависят от GGUF, это размер весов, не total RAM. Проверить upstream license, model architecture, Jinja/structured tools support и версию llama.cpp до скачивания. Ornith model-card benchmarks не переносить на телефон; реальные T02/T04/T05/T10/T11 и coding fixtures с одинаковым budget/temperature, latency, success, tool-call correctness, memory, heat. Для «Друида» Qwen3.5-4B с совместимым mmproj или Gemma 3 4B + matching projector; F16 не универсальная обязательность. Vision не гарантирует видовую идентификацию. Abliterated variants — только сравнительная модельная гипотеза, не основание ослаблять permission gates. Local Dream — внешний image generation tool, не встраивать генеративный runtime. Модели, профили и optional tools не блокируют архитектурный POC.

### Следующий шаг / decision gates (рабочие названия версий, не обещание релиза)
0.5.1-alpha stabilization: установленная 0.5.0-alpha, накопительный JS dd5ab38, T11 repeat PRIORITY, затем T04/T07/T10. После проверки защиты T12–T14 только disposable SAF roots. Продолжить T01–T40 по существующему протоколу; JSON exports предпочтительны. Не разрешать доступ к реальным научным данным до acceptance.
0.6.0 reuse audit + POC: отдельная экспериментальная ветка, исходники CA/BR/AA/OC — конкретный файл/лицензия/зависимости/способ reuse; сначала проверить external runtime installation и простой localhost chat, затем один структурированный tool call, chained read/hash/create с подтверждением, deny persistence, cancel, restart, offline. Измерить память/токены/TTFT/скорость и время на задачу. Если тесты не пройдены, legacy остается; никаких необратимых замен. POC не должен требовать большой новый APK без доказанного выигрыша.
0.7.0 universal runtime: выбрать winning architecture по gate, интегрировать динамический MCP, проекты, shell process lifecycle/Git checkpoints, ограниченный доступ; переиспользовать готовый код вместо самописного где возможно.
0.8.0 official agents: Codex/Claude через официальные интерфейсы, облачные API, общая permission boundary, подтверждённая передача состояния и resume.
0.9.0 profiles/ensembles/vision: инженер/исследователь/Android/Друид, модели и Skills.
1.0.0: сквозная acceptance, regression, recovery, docs. Никакого заявленного срока.


## 2026-12-15 — proposed reprioritization: cloud executor, self-build and physical MCU demo

User wants to defer manual device tests and reduce copy/paste and thermal load via cloud agent access; second goal is agent-generated code, compilation/upload and observable firmware execution on a spare ESP32-C3/Arduino. Proposed next milestone, not implemented.

- Current chatModes.ts allowedTools explicitly excludes LOCAL_NAMES for remote models via modes.agent&&local. useChatSession.ts also gates system instructions, evidence, tool discovery, skills, MCP, foreground and scope cleanup by local. Do not blindly remove local checks (local context/compaction/parser paths depend on model type). Separate execution capability from inference origin. First remote API agent POC: consent to tool data sent to provider, real tool_calls/tool role roundtrip, local read-only status/files, then isolated writes, refusal/unknown outcome protection, journals, no cloud credentials in exports. Ordinary ChatGPT subscription is not API entitlement; Codex official sign-in/App Server separate. This chat has no phone connection. Phone-side MCP host is distinct from current MCP client; use scoped authenticated sessions and local-only endpoint where possible. Remote connection optional, no unauthenticated public port.
- Quick comparative test of androidagent as separate APK before porting: pinned 447ae6508d05c7531379afa9c3a29919addeb275 (Apache-2.0 app), official Codex login, harmless device_status then disposable file and USB enumeration. docs/TESTING.md reports authenticated Codex device/docker status on Lenovo tablet v0.4.4; v0.5.0 clean emulator runtime checks, not physical hardware validation. No verified physical ESP flashing or Claude account-backed run. Avoid claims of end-to-end physical MCU success before device evidence.
- Self-build harness: versioned machine-readable cases independent of model, deterministic expected results, model-neutral dispatcher, disposable fixtures, raw tool traces and thermal/energy metrics. Separate stable supervisor from test app; restricted repo branch/credentials, CI build/test, authenticated artifacts + pinned signing trust and runtime compatibility, explicit install approval for native APK unless Android permits otherwise, last-known-good JS rollback, bounded retries/time/budget, no self-editing safety policies or test oracle, no auto replay unknown results, no production data or unapproved stable publication. Compare cloud-vs-local with same cases. Device-side permission prompts and physical setup still require user when applicable. No background run claimed.
- MCU donor actual files at androidagent pinned revision: docs/USB.md, UsbTools.java, UsbSessions.java, UsbSerialBridge.java, UsbArtifacts.java, UsbJobs.java, EspFlasher.java, usb/native/esp_jni.c, usb/sources.json and license manifests. Existing MCP esp_info / esp_flash, serial sessions, owner-scoped leases and artifacts. Upstream usb-serial-for-android 3.11.0 MIT, commit 8e694372dee4531d140766df7af3189d3d9531c5; Espressif esp-serial-flasher Apache-2.0 pinned 7d89055bc88302acc7ef339ae4277b96cbc22f3b, C/JNI. Preserve notices, audit dependencies and port only necessary transport, session and flashing layer behind shared policy; do not copy all Docker/ADB infrastructure. Physical ESP flash explicitly unverified upstream. Alternatives drakosha/esp-flash-android (esptool-js/WebView) and Dzarda7/esp-flasher-android (esp-serial-flasher) for further license/code audit; ArduinoDroid is a functional reference, not established open-source donor. ESP32-C3 native USB Serial/JTAG or UART adapter require actual board/transport identification. No assumption Termux has /dev/ttyUSB0 access. AVR Arduino needs separate uploader/protocol.
- Demo A (fast): spare ESP32-C3 with known compatible MicroPython already installed, OTG, native USB serial, REPL/raw-REPL file upload and observed output; not a new firmware flash. Demo B (full): agent generates C++/Arduino sketch with unique nonce, GitHub Actions or compatible local toolchain compiles exact target, manifest + hash + segments, user approves known spare board, ESP flasher verifies segments and reset, serial confirms nonce. No arbitrary offsets, erase/eFuse/security changes; don't claim rollback of interrupted flash. Initial cloud compile avoids phone toolchain/thermal burden; offline compilation separate acceptance. Prefer serial heartbeat over assuming onboard LED pin.
- Latest native Termux fix 621a640 requires APK; old alpha real Python marker proved execution but missing callback. Cloud tooling does not fix native callbacks. Prioritize cloud smoke test and callback-fixed APK, then hardware demo; defer batch rename, revoked-root and other unsafe mutation tests until guards are verified.

### Official ChatGPT plan connection (2026-12-15)
Use documented OSS Sign in with ChatGPT, not extracted Codex/ChatGPT credentials or backend-api. https://developers.openai.com/siwc/token-sharing-open-source/sign-in , /models-and-inference , /profiles-and-sessions , /preview-limitations. Public Responses endpoint requires store:false, stream:true, explicit history, namespaced function tools; no hosted tool_search or Chat Completions sampler fields. Separate local encrypted profile and user consent to device outputs. Account/usage eligibility and real model availability must be observed. POC 0.5.2 uses a native loopback listener, fixed HTTPS endpoints and existing AgentRunner; verify browser return, signature, model catalogue, text response, function roundtrip, cancellation and logout on actual phone before widening capabilities. Codex App Server still independent future integration.

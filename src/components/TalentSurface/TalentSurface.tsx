import React from 'react';
import {Pressable,View} from 'react-native';
import {Text} from 'react-native-paper';

import {talentUIRegistry} from '../../services/talents/TalentUIRegistry';
import {registerDefaultTalentUIs} from '../../services/talents/registerTalentUIs';
import {AgentStep} from '../../utils/types';

import {ToolErrorBlock} from '../ToolErrorBlock';
import {ToolMetricsFooter} from '../ToolMetricsFooter';
import {ToolUsedChip} from '../ToolUsedChip';

registerDefaultTalentUIs();

interface TalentSurfaceProps {
  /**
   * Persisted step data. The component iterates `step.toolCalls` in
   * array order and dispatches each to one of four cases:
   *
   *   1. <ToolErrorBlock />  — outcome.result.type === 'error'
   *   2. talent UI           — outcome exists, non-error, and the
   *                            TalentUIRegistry has a renderResult
   *                            for the call's name
   *   3. <ToolUsedChip />    — outcome exists, non-error, no
   *                            registered TalentUI
   *   4. (none)              — outcome not yet landed; the
   *                            ChatView-owned PendingIndicator covers
   *                            feedback during the in-flight window
   *
   * `outcome.callId === call.id` holds by construction: the runner
   * attaches the same normalized id to both `step_finished` (consumed
   * by `appendToolCall`) and `tool_call_finished` (consumed by
   * `appendToolOutcome`).
   */
  step?: AgentStep;
}

function localError(message:string):string{
  if(/User stopped the task|User declined or cancelled/.test(message))return 'Пользователь остановил задачу.';
  if(message.includes('User rejected this tool'))return 'Инструмент отклонён пользователем. Доступны другие разрешённые способы.';
  if(message.includes('request failed (401)'))return 'Ошибка авторизации (HTTP 401).';
  if(message.includes('request failed (403)'))return 'Отказ в доступе (HTTP 403).';
  if(message.includes('request failed (429)'))return 'Достигнут лимит запросов (HTTP 429).';
  if(message.includes('identical call already failed'))return 'Повторный вызов заблокирован: два одинаковых вызова завершились ошибкой.';
  if(message.includes('tool is unavailable for the current task'))return 'Инструмент отключён до конца задачи.';
  if(message.includes('Command not in minimal terminal allowlist'))return 'Команда отсутствует в списке разрешённых команд терминала.';
  if(message.includes('ENOENT'))return 'Файл или каталог не найден.';
  if(message.includes('Invalid workspace path'))return 'Недопустимый путь в рабочей директории.';
  return message;
}
const ToolDetails=({args,result}:{args:string;result:string})=>{
  const [open,setOpen]=React.useState(false);
  return <View style={{marginVertical:3}}>
    <Pressable onPress={()=>setOpen(!open)} accessibilityRole="button" accessibilityState={{expanded:open}}>
      <Text variant="labelSmall">{open?'Скрыть детали':'Аргументы и результат'} {open?'▴':'▾'}</Text>
    </Pressable>
    {open&&<View style={{padding:8,gap:6}}><Text variant="labelSmall">Аргументы</Text><Text selectable variant="bodySmall">{args}</Text><Text variant="labelSmall">Результат</Text><Text selectable variant="bodySmall">{result}</Text></View>}
  </View>;
};

export const TalentSurface: React.FC<TalentSurfaceProps> = ({step}) => {
  const calls = step?.toolCalls;
  if (!calls || calls.length === 0) {
    return null;
  }

  const outcomes = step?.toolOutcomes ?? [];
  const rendered: React.ReactNode[] = [];

  for (const call of calls) {
    const name = call.function?.name ?? '';
    const outcome = outcomes.find(o => o.callId === call.id);

    // 4. No outcome yet — pending indicator (ChatView) handles UX.
    if (!outcome) {
      continue;
    }

    const detail=(name.startsWith('local_')||name==='web_search'||name==='read_url')?<ToolDetails args={call.function.arguments} result={outcome.responseContent}/>:null;
    // 1. Error outcome — subtle inline error block.
    if (outcome.result.type === 'error') {
      rendered.push(
        <React.Fragment key={call.id}>
          <ToolErrorBlock
            toolName={name}
            errorMessage={detail ? localError(outcome.result.errorMessage) : outcome.result.errorMessage}
          />
          {detail}
        </React.Fragment>,
      );
      continue;
    }

    // 2. Registered talent UI for this tool name — render its result.
    //    The metrics footer (post-hoc tokens + duration) renders as a
    //    sibling beneath the result so each TalentUI can stay focused
    //    on its visual envelope; the footer is identical across all
    //    talents (visual family with AssistantTurnFooter).
    const ui = talentUIRegistry.get(name);
    if (ui?.renderResult) {
      const node = ui.renderResult(outcome.result);
      if (node != null) {
        rendered.push(
          <React.Fragment key={call.id}>
            {node}
            {call.metrics && <ToolMetricsFooter metrics={call.metrics} />}
            {detail}
          </React.Fragment>,
        );
        continue;
      }
    }

    // 3. No registered UI (or renderResult returned null) — subtle
    //    "used X" chip so the user still sees the tool was invoked.
    //    The chip carries metrics inline (same line) when present.
    rendered.push(
      <React.Fragment key={call.id}>
        <ToolUsedChip toolName={name} metrics={call.metrics} />
        {detail}
      </React.Fragment>,
    );
  }

  if (rendered.length === 0) {
    return null;
  }
  return <>{rendered}</>;
};

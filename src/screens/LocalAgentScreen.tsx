import React,{useCallback,useEffect,useState} from 'react';
import {Alert,AppState,ScrollView,StyleSheet,View,Share,Linking} from 'react-native';
import {Button,Card,Text,TextInput,List,RadioButton,Switch} from 'react-native-paper';
import {observer} from 'mobx-react';
import {useTheme} from '../hooks';
import {modelStore,chatSessionStore} from '../store';
import {ModelOrigin} from '../utils/types';
import {EspEngine} from '../services/localAgent/EspEngine';
import {mutationLocked,unlockMutations} from '../services/localAgent/mutationLock';
import {serverStore} from '../store/ServerStore';
import {CHATGPT_PLAN_SERVER,planRequest,cancelPlan,type PlanStatus} from '../api/chatGptPlan';
import {ROOT,TerminalEngine,TERMINAL_HELP,DeviceEngine,saveBridgeKey,clearBridgeKey,hasBridgeKey} from '../services/localAgent/tools';
import {agentModeStore} from '../services/localAgent/modeStore';
import {RUNTIME_VERSION} from '../services/localAgent/chatModes';
import type {ApprovalMode} from '../services/agent/ApprovalSession';
import {clearMemoryArchive} from '../services/localAgent/memoryStorage';
import {listRunJournals,clearRunJournals,type RunSummary} from '../services/localAgent/runJournal';
import {listSkills,importSkill,setSkillEnabled,removeSkill} from '../services/localAgent/skillStorage';
import {parseSkill,type StoredSkill} from '../services/agent/Skills';
import {getMcpConfig,saveMcpConfig,removeMcpConfig} from '../services/localAgent/mcpStorage';
import NativeLocalTerminal from '../specs/NativeLocalTerminal';
import {capabilityReport} from '../services/localAgent/capabilityDoctor';
type SharedRoot={id:string;name:string;available:boolean;write:boolean};
export const LocalAgentScreen=observer(()=>{
 const theme=useTheme();
 const [key,setKey]=useState('');
 const [configured,setConfigured]=useState(false);
 const [busy,setBusy]=useState(false);
 const [plan,setPlan]=useState<PlanStatus|null>(null);
 const [planBusy,setPlanBusy]=useState(false);
 const [planError,setPlanError]=useState('');
 const [planNetwork,setPlanNetwork]=useState('');
 const refreshPlan=useCallback(async()=>{const p=await planRequest<PlanStatus>('status');setPlan(p);return p;},[]);
 useEffect(()=>{
   let active=true;
   let timer:ReturnType<typeof setTimeout>|undefined;
   const refresh=(attempt=0)=>{
     if(!active)return;
     void refreshPlan().catch(()=>{
       if(active&&attempt<8&&AppState.currentState==='active')timer=setTimeout(()=>refresh(attempt+1),1000);
     });
   };
   refresh();
   const subscription=AppState.addEventListener('change',state=>{
     if(timer)clearTimeout(timer);
     if(state==='active')refresh();
   });
   return()=>{active=false;if(timer)clearTimeout(timer);subscription.remove();};
 },[refreshPlan]);
 const [command,setCommand]=useState('help');
 const [output,setOutput]=useState('');
 const [diagnostics,setDiagnostics]=useState('');
 const [roots,setRoots]=useState<SharedRoot[]>([]);
 const [refusalLocked,setRefusalLocked]=useState(false);
 const activeChatId=chatSessionStore.activeSessionId;
 useEffect(()=>{let active=true;if(activeChatId)void mutationLocked(activeChatId).then(v=>{if(active)setRefusalLocked(v);});else setRefusalLocked(false);return()=>{active=false;};},[activeChatId]);
 const [externalOutput,setExternalOutput]=useState('');
 const [espOutput,setEspOutput]=useState('');
 const [screenPackage,setScreenPackage]=useState('');
 const [screenState,setScreenState]=useState('');
 const [runs,setRuns]=useState<RunSummary[]>([]);
 const [skills,setSkills]=useState<StoredSkill[]>([]);
 const [skillText,setSkillText]=useState('');
 const [mcpUrl,setMcpUrl]=useState('');
 const [mcpToken,setMcpToken]=useState('');
 const [mcpEnabled,setMcpEnabled]=useState(false);
 const generationBusy=modelStore.isGenerationBusy;
 const locked=busy||planBusy||generationBusy;
 const refreshRoots=async()=>{if(NativeLocalTerminal){const result=JSON.parse(await NativeLocalTerminal.listWorkspaces());setRoots(result.roots??[]);}};
 const refreshRuns=async()=>setRuns(await listRunJournals());
 const refreshSkills=async()=>setSkills(await listSkills());
 useEffect(()=>{hasBridgeKey().then(setConfigured).catch(()=>setConfigured(false));void refreshRoots().catch(()=>{});void refreshRuns().catch(()=>{});void refreshSkills().catch(()=>{});void getMcpConfig().then(c=>{if(c){setMcpUrl(c.url);setMcpEnabled(c.enabled);}}).catch(()=>{});},[]);
 const report=(e:unknown)=>Alert.alert('Агент',e instanceof Error?e.message:String(e));
 const nativeAction=async(action:()=>Promise<unknown>)=>{setBusy(true);try{await action();}catch(e){report(e);}finally{setBusy(false);}};
 const chooseRoot=()=>void nativeAction(async()=>{if(!NativeLocalTerminal)throw new Error('Native workspace unavailable');await NativeLocalTerminal.pickWorkspace();await refreshRoots();});
 const revokeRoot=(id:string)=>Alert.alert('Отключить папку?','Агент потеряет доступ; файлы не удаляются.',[{text:'Отмена',style:'cancel'},{text:'Отключить',onPress:()=>void nativeAction(async()=>{await NativeLocalTerminal?.revokeWorkspace(id);await refreshRoots();})}]);
 const execute=async(device=false)=>{
  setBusy(true);
  try{const result=device?await new DeviceEngine().execute({action:'battery'}):await new TerminalEngine().execute({command});setOutput(result.summary);}
  catch(e){report(e);}finally{setBusy(false);}
 };
 const save=async()=>{try{await saveBridgeKey(key);setKey('');setConfigured(true);}catch(e){report(e);}};
 const forget=async()=>{try{await clearBridgeKey();setKey('');setConfigured(false);}catch(e){report(e);}};
 const chooseApproval=(value:string)=>{
   if(locked||!agentModeStore.ready)return;
   if(value==='full'){
     Alert.alert('Расширенный доступ','Агент сможет создавать и заменять файлы во внутренней папке без запросов. Внешние программы и сетевые запросы сохраняют отдельное подтверждение. После перезапуска вернётся ручной режим.',[
       {text:'Отмена',style:'cancel'},
       {text:'Включить',onPress:()=>{if(!modelStore.isGenerationBusy)agentModeStore.setApprovalMode('full');}},
     ]);
   }else if(value==='manual'||value==='auto')agentModeStore.setApprovalMode(value as ApprovalMode);
 };
 const forgetMemory=()=>Alert.alert('Очистить архив памяти?','Будут удалены только сохранённые снимки AgentMemory. История чатов и рабочие файлы сохранятся.',[
   {text:'Отмена',style:'cancel'},
   {text:'Удалить архив',style:'destructive',onPress:()=>{if(modelStore.isGenerationBusy)return;setBusy(true);void clearMemoryArchive().then(()=>agentModeStore.clearMemoryPreview()).catch(report).finally(()=>setBusy(false));}}
 ]);
 const section=(title:string)=><Text variant="labelMedium" style={{color:theme.colors.onSurfaceVariant,marginHorizontal:4,marginTop:8}}>{title}</Text>;
 return <ScrollView style={{flex:1,backgroundColor:theme.colors.background}} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
   <View style={styles.heading}>
    <Text variant="headlineSmall">Агент</Text>
    <Text variant="bodySmall" style={{color:theme.colors.onSurfaceVariant}}>Программный слой {RUNTIME_VERSION}</Text>
    <Text variant="bodyMedium">Режимы включаются в самом чате. Здесь настраивается исполнительная часть.</Text>
   </View>
   {section('ДИАГНОСТИКА')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Проверка возможностей</Text>
     <Text variant="bodySmall">Версия JS, отпечаток нативного ядра, SAF, Termux, AutoPie, Accessibility и USB. Только чтение состояния; без сетевых вызовов, запуска команд и запроса разрешений.</Text>
     <Button mode="contained" disabled={locked} onPress={()=>void nativeAction(async()=>setDiagnostics(JSON.stringify(await capabilityReport(),null,2)))}>Собрать отчёт</Button>
     {diagnostics?<><Text selectable variant="bodySmall">{diagnostics}</Text><Button disabled={locked} onPress={()=>void nativeAction(async()=>{await Share.share({message:diagnostics});})}>Поделиться отчётом</Button></>:null}
   </Card.Content></Card>
   {section('ПОЛИТИКА ИСПОЛНЕНИЯ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Защита после отказа</Text>
     <Text variant="bodySmall">После остановки операции в чате сохраняется режим проверки без изменений. Чтение доступно; запись, внешнее исполнение и управление приложениями заблокированы до ручного снятия защиты. Новый чат независим.</Text>
     <Text>{refusalLocked?'Изменяющие действия в текущем чате заблокированы':'Дополнительный запрет в текущем чате не установлен'}</Text>
      {refusalLocked?<Text variant="bodySmall" style={{color:theme.colors.error}}>Этот чат заблокирован для изменений после отказа. Для нового задания снимите запрет или откройте новый чат.</Text>:null}
     <Button disabled={locked||!activeChatId||!refusalLocked} onPress={()=>{if(!activeChatId)return;const id=activeChatId;Alert.alert('Снять запрет на изменения?','Разрешения на отдельные операции по-прежнему действуют. Отменённая задача не возобновляется автоматически. Отправьте новое поручение.',[{text:'Отмена',style:'cancel'},{text:'Снять запрет',onPress:()=>{if(modelStore.isGenerationBusy)return;void nativeAction(async()=>{await unlockMutations(id);setRefusalLocked(false);});}}]);}}>Снять запрет для текущего чата</Button>
   </Card.Content></Card>
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Глубина агентного цикла</Text>
     <Text variant="bodySmall">Максимум шагов модели с инструментами за одну задачу. Дополнительный итоговый ответ возможен после достижения лимита.</Text>
     <View style={styles.counter}><Button disabled={locked||!agentModeStore.ready||agentModeStore.maxTurns<=3} onPress={()=>agentModeStore.setMaxTurns(agentModeStore.maxTurns-1)}>−</Button><Text variant="headlineMedium">{agentModeStore.maxTurns}</Text><Button disabled={locked||!agentModeStore.ready||agentModeStore.maxTurns>=20} onPress={()=>agentModeStore.setMaxTurns(agentModeStore.maxTurns+1)}>+</Button></View>
     <Text variant="bodySmall">Запуск Python, внешние действия и отправка данных регулируются отдельными разрешениями.</Text>
   </Card.Content></Card>
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Разрешения агента</Text>
     <RadioButton.Group value={agentModeStore.approvalMode} onValueChange={chooseApproval}>
       <RadioButton.Item label="Ручное подтверждение" value="manual" disabled={locked||!agentModeStore.ready}/>
       <RadioButton.Item label="Подтверждать за меня" value="auto" disabled={locked||!agentModeStore.ready}/>
       <RadioButton.Item label="Полный доступ к рабочей папке" value="full" disabled={locked||!agentModeStore.ready}/>
     </RadioButton.Group>
     <Text variant="bodySmall">{agentModeStore.approvalMode==='manual'?'Запрос разрешения перед изменениями.':agentModeStore.approvalMode==='auto'?'Новые файлы и папки во внутренней директории — автоматически. Замена файлов требует разрешения.':'Создание и замена файлов во внутренней директории — автоматически, с резервной копией. Режим сбрасывается после перезапуска.'}</Text>
     <Text variant="bodySmall">Для поиска и чтения страниц можно выдать разрешение до конца задачи. Python и внешние изменения требуют индивидуального подтверждения.</Text>
   </Card.Content></Card>
   {section('ПОДПИСКА CHATGPT')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Continue with ChatGPT</Text>
     <Text variant="bodySmall">Официальный вход для open-source приложений. Использует доступные модели и лимиты подписки, без API-ключа. Токены хранятся на устройстве; история ChatGPT не импортируется.</Text>
     <Text>{plan?.connected?'Подключено '+(plan.email||''):plan?.registered?'Требуется повторный вход':'Не подключено'}</Text>
     {planBusy?<Text variant="bodySmall">Вход выполняется. После подтверждения сразу вернитесь из браузера в PocketPal: обмен кода начнётся в открытом приложении.</Text>:null}
     {planError?<Text selectable variant="bodySmall" style={{color:theme.colors.error}}>Ошибка ChatGPT: {planError}</Text>:null}
     <Button mode="contained" disabled={locked||!NativeLocalTerminal?.chatGptPlan} onPress={()=>{setPlanError('');setPlanBusy(true);void (async()=>{try{const p=await planRequest<PlanStatus>('signin');setPlan(p);if(p.connected){serverStore.enableChatGPTPlan();const result=await serverStore.fetchModelsForServer(CHATGPT_PLAN_SERVER);if(!result.ok)throw Error(result.error||'Не удалось получить модели');}}catch(e){setPlanError(e instanceof Error?e.message:String(e));await refreshPlan().catch(()=>{});}finally{setPlanBusy(false);}})();}}>Continue with ChatGPT</Button>
     <Button disabled={locked||!NativeLocalTerminal?.chatGptPlan} onPress={()=>void nativeAction(async()=>{setPlanError('');try{const p=await refreshPlan();if(p.connected){serverStore.enableChatGPTPlan();const result=await serverStore.fetchModelsForServer(CHATGPT_PLAN_SERVER);if(!result.ok)throw Error(result.error||'Не удалось получить модели');}}catch(e){setPlanError(e instanceof Error?e.message:String(e));}})}>Проверить состояние подключения</Button>
     <Button disabled={locked||!NativeLocalTerminal?.chatGptPlan} onPress={()=>void nativeAction(async()=>{setPlanNetwork('Проверка DNS и HTTPS…');try{const result=await planRequest<unknown>('network_doctor');setPlanNetwork(JSON.stringify(result,null,2));}catch(e){setPlanNetwork(e instanceof Error?e.message:String(e));}})}>Диагностика сети ChatGPT</Button>
     {planNetwork?<><Text selectable variant="bodySmall">{planNetwork}</Text><Button disabled={locked} onPress={()=>void Share.share({message:planNetwork}).catch(report)}>Поделиться диагностикой</Button></>:null}
     {planBusy?<Button onPress={()=>void cancelPlan()}>Отменить вход / запрос</Button>:null}
     <Button disabled={locked||!plan?.connected} onPress={()=>void nativeAction(async()=>{serverStore.enableChatGPTPlan();const result=await serverStore.fetchModelsForServer(CHATGPT_PLAN_SERVER);if(!result.ok)throw Error(result.error||'Не удалось получить модели');await refreshPlan();})}>Обновить модели подписки</Button>
     {(serverStore.serverModels.get(CHATGPT_PLAN_SERVER)??[]).map(m=><Button key={m.id} disabled={locked||!plan?.connected||serverStore.userSelectedModels.some(x=>x.serverId===CHATGPT_PLAN_SERVER&&x.remoteModelId===m.id)} onPress={()=>serverStore.addUserSelectedModel(CHATGPT_PLAN_SERVER,m.id)}>Добавить {m.display_name||m.id} в выбор моделей</Button>)}
     <Button disabled={locked} onPress={()=>void Linking.openURL('https://chatgpt.com/settings/usage').catch(report)}>Управление использованием</Button>
     <Button disabled={locked||!plan?.registered} onPress={()=>void nativeAction(async()=>{const p=await planRequest<PlanStatus>('signout');setPlan(p);agentModeStore.setCloudDeviceEnabled(false);serverStore.removeServer(CHATGPT_PLAN_SERVER);if(!p.revocation_confirmed)Alert.alert('Выход','Локальные токены удалены. Удалённый отзыв не подтверждён; проверьте доступ приложения в ChatGPT.');})}>Выйти из ChatGPT</Button>
     <Text variant="bodySmall">После добавления модели выберите её в новом чате и включите облачный агент ниже. Эксперимент: текст и клиентские инструменты; ответы отображаются по завершении шага.</Text>
   </Card.Content></Card>
   {section('ОБЛАЧНЫЙ АГЕНТ — ЭКСПЕРИМЕНТ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <View style={styles.counter}><Text variant="titleMedium" style={{flex:1}}>Инструменты телефона для удалённой модели</Text><Switch value={agentModeStore.cloudDeviceEnabled} disabled={locked||!agentModeStore.ready} onValueChange={v=>{if(locked||modelStore.isGenerationBusy)return;if(!v){agentModeStore.setCloudDeviceEnabled(false);return;}Alert.alert('Разрешить облачный агент?', 'Выбранному удалённому провайдеру отправляются сообщения чата и результаты разрешённых инструментов, включая содержимое файлов и stdout. Используйте новый тестовый чат и пустые тестовые папки, без ключей и личных данных. Каждый вызов подтверждается отдельно. Доступ отключается после перезапуска.',[{text:'Отмена',style:'cancel'},{text:'Включить эксперимент',onPress:()=>{if(!modelStore.isGenerationBusy)agentModeStore.setCloudDeviceEnabled(true);}}]);}}/></View>
     <Text variant="bodySmall">Добавьте OpenAI-совместимый сервер в меню моделей, выберите удалённую модель с tool calling, затем включите режим агента в новом чате. Отдельная тарификация API возможна. Это не авторизация Codex или ChatGPT. Файлы, диагностика, Termux, Android, USB-инвентаризация и нативный ESP32-C3 — с индивидуальным согласием. Accessibility, AutoPie и внешние MCP в облачном POC не включены. Hybrid настраивается ниже.</Text>
   </Card.Content></Card>
   {section('ESP32-C3 — USB')}
    <Card mode="outlined"><Card.Content style={styles.gap}>
      <Text variant="bodySmall">Экспериментальный нативный ESP-программатор: USB Serial/JTAG 303a:1001, MicroPython. Используйте запасную ESP32-C3 с 4 МиБ flash и кабель передачи данных. Не требуются root или Termux. Первичная запись меняет прошивку; BOOT/RESET вручную. После установки среды можно попросить агента записать main.py и запустить его.</Text>
      <Button disabled={locked||!NativeLocalTerminal?.espOp} onPress={()=>void nativeAction(async()=>{if(!NativeLocalTerminal)throw Error('ESP native module unavailable');setEspOutput(JSON.stringify(JSON.parse(await NativeLocalTerminal.espOp('status',-1,'{}')),null,2));})}>Найти плату / проверить кэш</Button>
      <Button disabled={locked||!NativeLocalTerminal?.espOp} onPress={()=>void nativeAction(async()=>{const result=await new EspEngine().execute({action:'prepare_runtime'},{signal:new AbortController().signal});setEspOutput(result.summary);})}>Подготовить MicroPython</Button>
      {espOutput?<Text selectable variant="bodySmall">{espOutput}</Text>:null}
    </Card.Content></Card>
    {section('HYBRID — ЛОКАЛЬНЫЙ ИСПОЛНИТЕЛЬ')}
    <Card mode="outlined"><Card.Content style={styles.gap}>
      <Text variant="bodySmall">Выберите установленную GGUF-модель (рекомендуется небольшая tool-calling модель 1–4B). В облачном чате переключатель Cloud / Hybrid разрешает Astra либо выполнять действия самой, либо делегировать задачу этому локальному исполнителю. Локальный исполнитель запускается временно на CPU, без смены активной модели. Каждый вызов телефона по-прежнему требует согласия.</Text>
      <RadioButton.Group value={agentModeStore.hybridWorkerModelId} onValueChange={id=>{if(!locked)agentModeStore.setHybridWorkerModel(id);}}>
        <RadioButton.Item label="Не выбран" value="" disabled={locked||!agentModeStore.ready}/>
        {modelStore.availableModels.filter(m=>m.origin!==ModelOrigin.REMOTE).map(m=><RadioButton.Item key={m.id} label={m.name} value={m.id} disabled={locked||!agentModeStore.ready}/>)}
      </RadioButton.Group>
    </Card.Content></Card>
    {section('ПАМЯТЬ АГЕНТА')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <View style={styles.counter}><Text variant="titleMedium" style={{flex:1}}>Автоматическое сжатие</Text><Switch value={agentModeStore.memoryEnabled} disabled={locked||!agentModeStore.ready} onValueChange={v=>agentModeStore.setMemoryEnabled(v)}/></View>
     <Text variant="bodySmall">Сохраняет исходную задачу и полный архив, затем освобождает контекст локальной текстовой модели. Архив остаётся внутри приложения.</Text>
     <View style={styles.counter}><Button disabled={locked||!agentModeStore.ready||!agentModeStore.memoryEnabled||agentModeStore.memoryThreshold<=60} onPress={()=>agentModeStore.setMemoryThreshold(agentModeStore.memoryThreshold-5)}>−</Button><Text variant="headlineSmall">{agentModeStore.memoryThreshold}%</Text><Button disabled={locked||!agentModeStore.ready||!agentModeStore.memoryEnabled||agentModeStore.memoryThreshold>=85} onPress={()=>agentModeStore.setMemoryThreshold(agentModeStore.memoryThreshold+5)}>+</Button></View>
     <Text variant="bodySmall">Порог запуска; резерв для следующего ответа может снизить фактический порог.</Text>
     <Button disabled={locked} onPress={forgetMemory}>Очистить архив памяти</Button>
     {agentModeStore.lastMemory?<List.Accordion title="Последнее сжатие" description={agentModeStore.lastMemory.before+' → '+agentModeStore.lastMemory.after+' токенов'}><View style={styles.detail}><Text selectable variant="bodySmall">{agentModeStore.lastMemory.folder}</Text><Text selectable variant="bodySmall">{agentModeStore.lastMemory.markdown}</Text></View></List.Accordion>:<Text variant="bodySmall">Сжатий в этом запуске приложения пока нет.</Text>}
   </Card.Content></Card>
   {section('РОЛИ И МОДЕЛИ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Планировщик и рецензент</Text>
     <Text variant="bodySmall">Последовательные текстовые консультации, до двух за задачу в общем бюджете. Основной агент выбирает, нужна ли помощь. Консультант не исполняет инструменты. Облачный вызов требует отдельного согласия и показывает отправляемые данные; автоматического перехода в облако нет.</Text>
     <RadioButton.Group value={agentModeStore.consultMode==='remote'?'remote:'+agentModeStore.consultModel:agentModeStore.consultMode} onValueChange={value=>{if(locked||!agentModeStore.ready)return;if(value==='off'||value==='local')agentModeStore.setConsult(value);else if(value.startsWith('remote:'))agentModeStore.setConsult('remote',value.slice(7));}}>
       <RadioButton.Item label="Не использовать" value="off" disabled={locked}/>
       <RadioButton.Item label="Текущая локальная модель" value="local" disabled={locked}/>
       {serverStore.userSelectedModels.map(m=>{const key=m.serverId+'/'+m.remoteModelId;const server=serverStore.servers.find(s=>s.id===m.serverId);return server?<RadioButton.Item key={key} label={server.name+' / '+m.remoteModelId} value={'remote:'+key} disabled={locked}/>:null;})}
     </RadioButton.Group>
     <Text variant="bodySmall">Дополнительные серверы и API-ключи настраиваются в существующем меню моделей PocketPal.</Text>
   </Card.Content></Card>
   {section('MCP')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Подключаемый сервер инструментов</Text>
     <Text variant="bodySmall">Экспериментальный Streamable HTTP 2025-11-25 / 2025-03-26, JSON или конечный SSE-ответ. HTTPS или локальный loopback. Не подключается автоматически; каждый сетевой вызов требует согласия. Ключ хранится в Keychain.</Text>
     <TextInput label="URL MCP" mode="outlined" autoCapitalize="none" autoCorrect={false} value={mcpUrl} onChangeText={setMcpUrl} editable={!locked}/>
     <TextInput label="Bearer (необязательно; пустое поле сохраняет текущий ключ для прежнего URL)" mode="outlined" secureTextEntry value={mcpToken} onChangeText={setMcpToken} editable={!locked}/>
     <Text variant="bodySmall">{mcpEnabled?'Сохранённая конфигурация включена':'Выключено'}</Text>
     <Button disabled={locked||!mcpUrl.trim()} onPress={()=>Alert.alert('Доверять этому MCP-серверу?',mcpUrl+'\nСервер будет доступен локальному агенту. Каждый вызов подтверждается отдельно.',[{text:'Отмена',style:'cancel'},{text:'Сохранить и включить',onPress:()=>void nativeAction(async()=>{await saveMcpConfig(mcpUrl,mcpToken,true);setMcpToken('');setMcpEnabled(true);})}])}>Сохранить и включить</Button>
     <Button disabled={locked||!mcpUrl.trim()} onPress={()=>void nativeAction(async()=>{await saveMcpConfig(mcpUrl,mcpToken,false);setMcpToken('');setMcpEnabled(false);})}>Сохранить выключенным</Button>
     <Button disabled={locked} onPress={()=>void nativeAction(async()=>{await removeMcpConfig();setMcpUrl('');setMcpToken('');setMcpEnabled(false);})}>Удалить сервер и ключ</Button>
   </Card.Content></Card>
   {section('SKILLS И HOOKS')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Проверенные инструкции</Text>
     <Text variant="bodySmall">Вставьте содержимое SKILL.md (name, description и необязательный hooks в JSON). Импорт не включает инструкцию автоматически. Hooks могут только добавить заметку или запретить конкретный инструмент; не запускают код.</Text>
     <TextInput label="SKILL.md" mode="outlined" multiline value={skillText} onChangeText={setSkillText} maxLength={24000} editable={!locked}/>
     <Button disabled={locked||!skillText.trim()} onPress={()=>void nativeAction(async()=>{parseSkill(skillText);await importSkill(skillText);setSkillText('');await refreshSkills();})}>Импортировать (выключено)</Button>
     {skills.map(item=><List.Accordion key={item.manifest.name} title={item.manifest.name} description={item.enabled?'Включён':'Выключен'}><View style={styles.detail}><Text>{item.manifest.description}</Text><Text selectable variant="bodySmall">{item.manifest.source}</Text><Button disabled={locked} onPress={()=>void nativeAction(async()=>{await setSkillEnabled(item.manifest.name,!item.enabled);await refreshSkills();})}>{item.enabled?'Выключить':'Включить после проверки'}</Button><Button disabled={locked} onPress={()=>Alert.alert('Удалить инструкцию?',item.manifest.name,[{text:'Отмена',style:'cancel'},{text:'Удалить',style:'destructive',onPress:()=>void nativeAction(async()=>{await removeSkill(item.manifest.name);await refreshSkills();})}])}>Удалить</Button></View></List.Accordion>)}
   </Card.Content></Card>
   {section('ФОНОВОЕ ВЫПОЛНЕНИЕ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <View style={styles.counter}><Text variant="titleMedium" style={{flex:1}}>Уведомление активной задачи</Text><Switch disabled={locked||!agentModeStore.ready} value={agentModeStore.foregroundTasks} onValueChange={v=>agentModeStore.setForegroundTasks(v)}/></View>
     <Text variant="bodySmall">Экспериментальный foreground service для запущенной пользователем задачи и кнопка остановки в уведомлении. Разрешите уведомления Android. Не гарантирует работу JavaScript при блокировке экрана или остановке процесса. Незавершённые внешние команды не запускаются повторно.</Text>
   </Card.Content></Card>
   {section('ЖУРНАЛ ЗАПУСКОВ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Последние задачи</Text>
     <Text variant="bodySmall">Фиксируются только статусы и имена инструментов, без аргументов и текста чата. Незавершённые операции не воспроизводятся автоматически.</Text>
     {runs.slice(0,8).map(run=><View key={run.id} style={styles.detail}><Text>{run.started?new Date(run.started).toLocaleString():'Дата неизвестна'}</Text><Text variant="bodySmall">{({unfinished:'Не завершён или активен',returned:'Ответ получен (не проверка задачи)',budget:'Лимит шагов',blocked:'Остановлен отказом',cancelled:'Отменён',failed:'Ошибка',unknown:'Неизвестный результат — требуется проверка'} as const)[run.status]}</Text><Text variant="bodySmall">Вызовы: {run.calls}, без результата: {run.pending}, ошибки: {run.errors}</Text></View>)}
     <Button disabled={locked} onPress={()=>void nativeAction(refreshRuns)}>Обновить журнал</Button>
     <Button disabled={locked||runs.length===0} onPress={()=>Alert.alert('Очистить журнал?','История чатов и файлы не удаляются.',[{text:'Отмена',style:'cancel'},{text:'Очистить',style:'destructive',onPress:()=>void nativeAction(async()=>{if(modelStore.isGenerationBusy)return;await clearRunJournals();await refreshRuns();})}])}>Очистить журнал</Button>
   </Card.Content></Card>
   {section('ИНСТРУМЕНТЫ')}
   <Card mode="outlined">
     <List.Accordion title="Рабочая директория" description={agentModeStore.defaultWorkspace==='private'?'Внутренняя папка':roots.find(r=>r.id===agentModeStore.defaultWorkspace)?.name??'Выбранная папка недоступна'} left={p=><List.Icon {...p} icon="folder-outline"/>}>
       <View style={styles.detail}><Text variant="bodySmall">Основная папка для обычных файловых задач. Можно переключаться между подключёнными папками. Служебная память, журнал и прежние файлы остаются во внутреннем хранилище.</Text>
       <RadioButton.Group value={agentModeStore.defaultWorkspace} onValueChange={value=>{if(locked||!agentModeStore.ready)return;if(value==='private'||roots.some(r=>r.id===value&&r.available))void nativeAction(()=>agentModeStore.setDefaultWorkspace(value));}}>
         <RadioButton.Item label="Внутренняя папка (приватная)" value="private" disabled={locked}/>
         {roots.map(root=><RadioButton.Item key={root.id} label={root.name+(root.available?'':' — доступ потерян')} value={root.id} disabled={locked||!root.available}/>)}
       </RadioButton.Group>
       <Text selectable variant="bodySmall">{ROOT}</Text><Text variant="bodySmall">Внутренний путь недоступен обычному файловому менеджеру. Подключите общую папку, чтобы видеть создаваемые файлы в Android Files. При потере доступа к выбранной папке агент не переключается сам.</Text>
       <Button disabled={locked||!NativeLocalTerminal} onPress={chooseRoot}>Добавить рабочую папку</Button></View>
     </List.Accordion>
     <List.Accordion title="Терминал и устройство" description="Ручная проверка инструментов" left={p=><List.Icon {...p} icon="console"/>}>
       <View style={styles.detail}>
         <Text variant="bodySmall">{TERMINAL_HELP}</Text>
         <TextInput label="Команда" value={command} onChangeText={setCommand} autoCapitalize="none" autoCorrect={false} mode="outlined"/>
         <Button mode="contained" disabled={locked} onPress={()=>void execute()}>Выполнить</Button>
         <Button disabled={locked} onPress={()=>void execute(true)}>Проверить аккумулятор</Button>
         {output?<Text selectable variant="bodySmall">{output}</Text>:null}
       </View>
     </List.Accordion>
   </Card>
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Рабочие и дополнительные папки (SAF)</Text>
     <Text variant="bodySmall">Выберите папки через системный диалог. Чтение, создание, SHA-256, копирование и поддерживаемые провайдером перемещение/переименование. Пакетное переименование через предварительный план и журнал. Без перезаписи и удаления.</Text>
     {locked?<Text variant="bodySmall" style={{color:theme.colors.onSurfaceVariant}}>{generationBusy?'Управление папками временно отключено: выполняется задача агента. Вернитесь в чат и дождитесь завершения или остановите генерацию.':'Выполняется настройка. Управление папками доступно после завершения операции.'}</Text>:!agentModeStore.ready?<Text variant="bodySmall">Загружаются настройки агента.</Text>:null}
     <Text variant="bodySmall">Основная: {agentModeStore.defaultWorkspace==='private'?'Внутренняя папка':roots.find(r=>r.id===agentModeStore.defaultWorkspace)?.name??'Недоступна'}</Text>
     {roots.map(root=><View key={root.id} style={styles.detail}><Text>{root.name}{agentModeStore.defaultWorkspace===root.id?' · основная':''}</Text><Text selectable variant="bodySmall">{root.id}</Text><Text variant="bodySmall">{!root.available?'Доступ потерян':root.write?'Чтение и создание':'Только чтение'}</Text><Button disabled={locked||!root.available||!agentModeStore.ready||agentModeStore.defaultWorkspace===root.id} onPress={()=>void nativeAction(()=>agentModeStore.setDefaultWorkspace(root.id))}>Назначить основной</Button><Button disabled={locked} onPress={()=>revokeRoot(root.id)}>Отключить</Button></View>)}
     <Button mode="contained" disabled={locked||!NativeLocalTerminal} onPress={chooseRoot}>Подключить папку</Button>
     <Button disabled={locked||!NativeLocalTerminal} onPress={()=>void nativeAction(refreshRoots)}>Обновить список</Button>
   </Card.Content></Card>
   {section('УПРАВЛЕНИЕ ПРИЛОЖЕНИЯМИ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Accessibility (экспериментально)</Text>
     <Text variant="bodySmall">Разрешение Android включается только вручную. Затем выберите точный package одного приложения (для первого теста — калькулятор). Агент сможет читать видимые узлы и нажимать их в течение пяти минут, не выходя из выбранного приложения. Завершение задачи отзывает доступ. Не используйте для паролей, оплаты или системных разрешений.</Text>
     <Button disabled={locked||!NativeLocalTerminal} onPress={()=>void nativeAction(async()=>{await NativeLocalTerminal?.openAccessibilitySettings();})}>Открыть настройки Accessibility</Button>
     <TextInput label="Package приложения" mode="outlined" autoCorrect={false} autoCapitalize="none" value={screenPackage} onChangeText={setScreenPackage} editable={!locked}/>
     <Button disabled={locked||!screenPackage.trim()||!NativeLocalTerminal} onPress={()=>Alert.alert('Разрешить управление одним приложением?',screenPackage+'\nЧтение интерфейса, нажатия, прокрутка и ввод текста на пять минут; до окончания ближайшей задачи.',[{text:'Отмена',style:'cancel'},{text:'Разрешить',onPress:()=>void nativeAction(async()=>{if(NativeLocalTerminal)setScreenState(await NativeLocalTerminal.armScreen(screenPackage.trim()));})}])}>Разрешить на одну задачу</Button>
     <Button disabled={!NativeLocalTerminal} onPress={()=>void nativeAction(async()=>{if(NativeLocalTerminal)setScreenState(await NativeLocalTerminal.disarmScreen());})}>Немедленно отозвать доступ</Button>
     <Button disabled={locked||!NativeLocalTerminal} onPress={()=>void nativeAction(async()=>{if(NativeLocalTerminal)setScreenState(await NativeLocalTerminal.screenStatus());})}>Проверить состояние</Button>
     {screenState?<Text selectable variant="bodySmall">{screenState}</Text>:null}
   </Card.Content></Card>
   {section('ВНЕШНИЕ ИСПОЛНИТЕЛИ')}
   <Card mode="outlined"><Card.Content style={styles.gap}>
     <Text variant="titleMedium">Внешние программы · Termux / AutoPie</Text>
     <Text variant="bodySmall">Прямой Termux RUN_COMMAND: установите Termux, разрешите внешние приложения в его настройках и выдайте Android-разрешение. Наличие разрешения ещё не подтверждает работоспособность. AutoPie открывает собственный диалог сценария. Агент может искать произвольные CLI-команды и приложения, выполнять согласованные сценарии и использовать установленные программы. USB-разрешение не передаётся между приложениями. Наличие программы или USB-доступа не гарантирует совместимость.</Text>
     <Button disabled={locked||!NativeLocalTerminal} onPress={()=>void nativeAction(async()=>{if(NativeLocalTerminal)setExternalOutput(await NativeLocalTerminal.termuxStatus());})}>Проверить наличие исполнителей</Button>
     <Button disabled={locked||!NativeLocalTerminal} onPress={()=>void nativeAction(async()=>{if(NativeLocalTerminal)setExternalOutput(await NativeLocalTerminal.requestTermuxPermission());})}>Запросить разрешение Termux</Button>
     {externalOutput?<Text selectable variant="bodySmall">{externalOutput}</Text>:null}
   </Card.Content></Card>
   <Card mode="outlined"><List.Accordion title="Termux" description={configured?'Ключ сохранён; связь не проверена':'Не настроено'} left={p=><List.Icon {...p} icon="connection"/>}>
     <View style={styles.detail}>
       <Text variant="bodySmall">Необязательный мост 0.2.0. Python работает с разрешениями Termux. Остановка чата не гарантирует остановку внешней программы.</Text>
       <TextInput mode="outlined" label="Ключ моста" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false}/>
       <Button disabled={!key.trim()||locked} onPress={()=>void save()}>Сохранить ключ</Button>
       <Button disabled={!configured||locked} onPress={()=>void forget()}>Удалить ключ</Button>
     </View>
   </List.Accordion></Card>
 </ScrollView>;
});
const styles=StyleSheet.create({content:{padding:16,gap:12,paddingBottom:40},heading:{gap:6},gap:{gap:10},counter:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},detail:{padding:16,gap:10}});

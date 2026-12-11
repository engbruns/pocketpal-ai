import React, {useState,useEffect} from 'react';
import NativeDevCenter from '../specs/NativeDevCenter';
import {Alert,ScrollView,StyleSheet} from 'react-native';
import {Button,Card,Text,TextInput} from 'react-native-paper';
import {useNavigation} from '@react-navigation/native';
import {observer} from 'mobx-react';
import {chatSessionStore,modelStore,palStore} from '../store';
import {ModelOrigin} from '../utils/types';
import {ROUTES} from '../utils/navigationConstants';
import {profile,type Mode} from '../services/localAgent/profile';
import {ROOT,TerminalEngine,TERMINAL_HELP,DeviceEngine,saveBridgeKey,clearBridgeKey,hasBridgeKey} from '../services/localAgent/tools';

export const LocalAgentScreen=observer(()=>{
  const nav=useNavigation<any>();
  const [key,setKey]=useState('');
  const [configured,setConfigured]=useState(false);
  const [busy,setBusy]=useState(false);
  const [command,setCommand]=useState('help');
  const [output,setOutput]=useState('');
  useEffect(()=>{hasBridgeKey().then(setConfigured).catch(()=>setConfigured(false));},[]);
  const report=(e:unknown)=>Alert.alert('Local Agent',e instanceof Error?e.message:String(e));
  const start=async(mode:Mode)=>{
    if(busy||modelStore.isGenerationBusy)return;
    if(!modelStore.activeModel||modelStore.activeModel.origin===ModelOrigin.REMOTE){
      Alert.alert('Local Agent','Load a local GGUF model first.');return;
    }
    setBusy(true);
    try{
      await palStore.ready;
      const data=profile(mode);
      let pal=palStore.pals.find(p=>p.source==='local'&&p.parameters?.localAgentMode===mode);
      if(!pal)pal=await palStore.createPal(data);
      else await palStore.updatePal(pal.id,data);
      chatSessionStore.resetActiveSession();
      await chatSessionStore.setActivePal(pal.id);
      nav.navigate(ROUTES.CHAT);
    }catch(e){report(e);}finally{setBusy(false);}
  };
  const terminal=async()=>{
    setBusy(true);
    try{setOutput((await new TerminalEngine().execute({command})).summary);}
    catch(e){report(e);}finally{setBusy(false);}
  };
  const battery=async()=>{
    setBusy(true);
    try{setOutput((await new DeviceEngine().execute({action:'battery'})).summary);}
    catch(e){report(e);}finally{setBusy(false);}
  };
  const save=async()=>{try{await saveBridgeKey(key);setKey('');setConfigured(true);}catch(e){report(e);}};
  const forget=async()=>{try{await clearBridgeKey();setKey('');setConfigured(false);}catch(e){report(e);}};
  return <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Card><Card.Content style={styles.gap}>
      <Text variant="headlineSmall">Local Agent 0.2.0</Text>
      <Text>Локальная модель · реальные инструменты</Text>
      <Text variant="bodySmall">Model: {modelStore.activeModel?.name??'Not loaded'}</Text>
      <Button mode="contained" disabled={busy||modelStore.isGenerationBusy} onPress={()=>void start('agent')}>Открыть чат агента</Button>
      <Button onPress={()=>nav.navigate(ROUTES.MODELS)}>Модели</Button>
      {NativeDevCenter?<Button mode="outlined" disabled={busy||modelStore.isGenerationBusy} onPress={()=>NativeDevCenter?.open()}>Dev Center · обновления и журнал</Button>:null}
    </Card.Content></Card>
    <Card><Card.Content style={styles.gap}>
      <Text variant="titleMedium">Терминал</Text>
      <Text variant="bodySmall">{TERMINAL_HELP}</Text>
      <TextInput label="Command" value={command} onChangeText={setCommand} autoCapitalize="none" autoCorrect={false}/>
      <Button mode="outlined" disabled={busy||modelStore.isGenerationBusy} onPress={()=>void terminal()}>Выполнить</Button>
      <Button disabled={busy||modelStore.isGenerationBusy} onPress={()=>void battery()}>Проверить аккумулятор</Button>
      {output?<Text selectable variant="bodySmall">{output}</Text>:null}
      <Text variant="bodySmall">Фиксированные команды Android и рабочая папка; не произвольный shell.</Text>
    </Card.Content></Card>
    <Card><Card.Content style={styles.gap}>
      <Text variant="titleMedium">Файлы</Text>
      <Text selectable variant="bodySmall">{ROOT}</Text>
      <Text>Поиск, чтение, запись, резервные копии. Внутренняя папка приложения; изменение требует подтверждения.</Text>
    </Card.Content></Card>
    <Card><Card.Content style={styles.gap}>
      <Text variant="titleMedium">Интернет-поиск</Text>
      <Text>Отдельный чат без доступа к устройству. Настрой Tavily в Settings.</Text>
      <Button mode="outlined" disabled={busy||modelStore.isGenerationBusy} onPress={()=>void start('web')}>Чат с поиском</Button>
      <Button onPress={()=>nav.navigate(ROUTES.SETTINGS)}>Настройки</Button>
    </Card.Content></Card>
    <Card><Card.Content style={styles.gap}>
      <Text variant="titleMedium">Внешние исполнители</Text>
      <Text>Опциональный Termux bridge 0.2.0: Python и общая папка Documents/LocalAgent. AutoPie — будущий адаптер.</Text>
      <Text variant="bodySmall">{configured?'Ключ сохранён; связь не проверена':'Не настроено'}</Text>
      <TextInput label="Bridge key" value={key} onChangeText={setKey} secureTextEntry autoCapitalize="none" autoCorrect={false}/>
      <Button disabled={!key.trim()} onPress={()=>void save()}>Сохранить ключ</Button>
      <Button disabled={!configured} onPress={()=>void forget()}>Удалить ключ</Button>
      <Text variant="bodySmall">Python работает с правами Termux; остановка чата не гарантирует остановку внешнего процесса.</Text>
    </Card.Content></Card>
  </ScrollView>;
});
const styles=StyleSheet.create({content:{padding:16,gap:12,paddingBottom:32},gap:{gap:8}});

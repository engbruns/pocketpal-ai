import React from 'react';
import {Alert, Linking, Pressable} from 'react-native';
import {agentModeStore} from '../../services/localAgent/modeStore';
import {ModelOrigin} from '../../utils/types';
import {Menu, Text, Button} from 'react-native-paper';
import {planUsageStore} from '../../api/chatGptPlanUsage';
import {CHATGPT_PLAN_SERVER} from '../../api/chatGptPlanWire';
import {Platform, View} from 'react-native';
import {observer} from 'mobx-react';

import {createStyles} from './styles';
import {HeaderRight} from '../HeaderRight';
import {ChatHeaderTitle} from '../ChatHeaderTitle';
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import {getDefaultHeaderHeight} from '@react-navigation/elements';
import {useTheme} from '../../hooks';
import {chatSessionStore, modelStore} from '../../store';
import {HeaderLeft} from '../HeaderLeft';

export const ChatHeader: React.FC = observer(() => {
  const theme = useTheme();
  const [usageOpen,setUsageOpen]=React.useState(false);
  const planActive=modelStore.activeModel?.serverId===CHATGPT_PLAN_SERVER;

  const insets = useSafeAreaInsets();
  const layout = useSafeAreaFrame();

  // On models with Dynamic Island the status bar height is smaller than the safe area top inset.
  // https://github.com/react-navigation/react-navigation/blob/e4815c538536ddccf4207b87bf3e2f1603dedd84/packages/elements/src/Header/Header.tsx#L52
  // NOTE: in v7, this is fixed and getDefaultHeaderHeight returns the correct height.

  const hasDynamicIsland = Platform.OS === 'ios' && insets.top > 50;
  const statusBarHeight = hasDynamicIsland ? insets.top - 5 : insets.top;

  const headerHeight = getDefaultHeaderHeight(layout, false, statusBarHeight);

  const styles = createStyles({theme, insets, headerHeight});

  const headerStyle = chatSessionStore?.shouldShowHeaderDivider
    ? styles.headerWithDivider
    : styles.headerWithoutDivider;

  return (
    <View testID="header-view" style={[styles.container, headerStyle]}>
      <View style={styles.leftSection}>
        <HeaderLeft />
        <ChatHeaderTitle />
      </View>
      {modelStore.activeModel?.origin===ModelOrigin.REMOTE&&agentModeStore.cloudDeviceEnabled?<Pressable accessibilityRole="button" accessibilityLabel="Переключить Cloud или Hybrid" disabled={modelStore.isGenerationBusy||!agentModeStore.ready} onPress={()=>{
        if(!agentModeStore.hybridEnabled&&!modelStore.availableModels.some(m=>m.origin!==ModelOrigin.REMOTE&&m.id===agentModeStore.hybridWorkerModelId)){Alert.alert('Hybrid','Выберите установленную локальную модель во вкладке Агент.');return;}
        agentModeStore.setHybridEnabled(!agentModeStore.hybridEnabled);
      }} style={{paddingHorizontal:6,paddingVertical:8,borderRadius:8,borderWidth:1,borderColor:theme.colors.outline}}><Text variant="labelSmall">{agentModeStore.hybridEnabled?'Hybrid':'Cloud'}</Text></Pressable>:null}
      {planActive?<Menu visible={usageOpen} onDismiss={()=>setUsageOpen(false)} anchor={
        <Pressable accessibilityRole="button" accessibilityLabel="Использование ChatGPT" onPress={()=>setUsageOpen(true)}
          style={{width:36,height:36,borderRadius:18,borderWidth:2,borderColor:theme.colors.onSurfaceVariant,alignItems:'center',justifyContent:'center'}}>
          <Text variant="labelMedium">—</Text>
        </Pressable>
      }>
        <View style={{padding:14,width:240,gap:8}}>
          <Text variant="titleSmall">Использование ChatGPT</Text>
          <Text variant="bodySmall">Остаток квоты: недоступен в текущей интеграции</Text>
          <Text variant="labelMedium">С начала запуска приложения</Text>
          <Text variant="bodySmall">Завершённые ответы API: {planUsageStore.responses}</Text>
          <Text variant="bodySmall">Вход: {planUsageStore.input.toLocaleString()} · выход: {planUsageStore.output.toLocaleString()}</Text>
          {planUsageStore.withoutUsage>0?<Text variant="bodySmall">Без полной статистики: {planUsageStore.withoutUsage}</Text>:null}
          <Text variant="bodySmall">Токены и технические API-лимиты не равны процентам подписки.</Text>
          {planUsageStore.observedAt?<Text variant="bodySmall">Последний ответ: {new Date(planUsageStore.observedAt).toLocaleTimeString()}</Text>:null}
          {Object.entries(planUsageStore.rateHeaders).map(([k,v])=><Text key={k} selectable variant="bodySmall">{k}: {v}</Text>)}
          {planUsageStore.rateHeaderNames.length?<Text selectable variant="bodySmall">Поля лимитов: {planUsageStore.rateHeaderNames.join(', ')}</Text>:<Text variant="bodySmall">Серверные поля лимитов пока не обнаружены.</Text>}
          <Button compact onPress={()=>{setUsageOpen(false);void Linking.openURL('https://chatgpt.com/settings/usage').catch(()=>{});}}>Управление лимитами</Button>
        </View>
      </Menu>:null}
      <HeaderRight />
    </View>
  );
});

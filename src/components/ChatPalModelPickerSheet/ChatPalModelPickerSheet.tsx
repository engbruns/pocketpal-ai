import React, {useContext, useEffect, useState} from 'react';
import {Alert, View, Pressable, Keyboard, Modal, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {observer} from 'mobx-react';
import {Text, Button, IconButton, Switch, Divider} from 'react-native-paper';
import {agentModeStore} from '../../services/localAgent/modeStore';
import {ModelOrigin} from '../../utils/types';
import type {ChatInputAdditionalProps} from '../ChatInput/ChatInput';

import {useTheme} from '../../hooks';
import {createStyles} from './styles';
import {modelStore, palStore, chatSessionStore, uiStore} from '../../store';
import {getModelSkills, L10nContext, Model} from '../../utils';
import {t} from '../../locales';
import type {Pal} from '../../types/pal';
import {CloseIcon} from '../../assets/icons';
import {SkillsDisplay} from '../SkillsDisplay';

type Section = 'models' | 'pals';

interface ChatPalModelPickerSheetProps {
  isVisible: boolean;
  chatInputHeight: number;
  reasoningControls?: ChatInputAdditionalProps;
  onClose: () => void;
  onModelSelect?: (modelId: string) => void;
  onPalSelect?: (palId: string | undefined) => void;
  onPalSettingsSelect?: (pal: Pal) => void;
}

const ObservedSkillsDisplay = observer(({model}) => {
  const hasProjectionModelWarning =
    model.supportsMultimodal &&
    model.visionEnabled &&
    modelStore.getProjectionModelStatus(model).state === 'missing';

  const toggleVision = async () => {
    if (!model.supportsMultimodal) {
      return;
    }
    try {
      await modelStore.setModelVisionEnabled(
        model.id,
        !modelStore.getModelVisionPreference(model),
      );
    } catch (error) {
      console.error('Failed to toggle vision setting:', error);
      // The error is already handled in setModelVisionEnabled (vision state is reverted)
      // We could show a toast/snackbar here if needed
    }
  };
  const visionEnabled = modelStore.getModelVisionPreference(model);

  return (
    <SkillsDisplay
      model={model}
      hasProjectionModelWarning={hasProjectionModelWarning}
      onVisionPress={toggleVision}
      onProjectionWarningPress={() =>
        model.defaultProjectionModel &&
        modelStore.checkSpaceAndDownload(model.defaultProjectionModel)
      }
      visionEnabled={visionEnabled}
    />
  );
});

export const ChatPalModelPickerSheet = observer(
  ({
    isVisible,
    onClose,
    onModelSelect,
    onPalSelect,
    reasoningControls,
  }: ChatPalModelPickerSheetProps) => {
    const [section, setSection] = useState<Section | null>(null);
    const theme = useTheme();
    const l10n = useContext(L10nContext);
    const styles = createStyles({theme});
    const insets = useSafeAreaInsets();
    const ru = uiStore.language === 'ru';
    const currentPal = palStore.pals.find(p => p.id === chatSessionStore.activePalId);
    const modes = agentModeStore.getModes(chatSessionStore.activeSessionId, currentPal);
    const localModel = modelStore.activeModel?.origin !== ModelOrigin.REMOTE;
    const locked = !agentModeStore.ready || modelStore.isGenerationBusy;
    const updateMode = (key: 'agent' | 'web') => agentModeStore.setModes(chatSessionStore.activeSessionId, {...modes, [key]: !modes[key]});

    useEffect(() => {
      if (isVisible) Keyboard.dismiss();
      else setSection(null);
    }, [isVisible]);

    const handleModelSelect = React.useCallback(
      async (model: (typeof modelStore.availableModels)[0]) => {
        if (modelStore.isGenerationBusy) return;
        try {
          onModelSelect?.(model.id);
          onClose();
          await modelStore.selectModel(model);
        } catch (e) {
          console.log(`Error: ${e}`);
        }
      },
      [onModelSelect, onClose],
    );

    const handlePalSelect = React.useCallback(
      async (pal: (typeof palStore.pals)[0] | undefined) => {
        if (modelStore.isGenerationBusy) return;
        await chatSessionStore.setActivePal(pal?.id);
        if (
          pal?.defaultModel &&
          modelStore.activeModel &&
          pal.defaultModel?.id !== modelStore.activeModelId
        ) {
          const palDefaultModel = modelStore.availableModels.find(
            m => m.id === pal.defaultModel?.id,
          );
          if (palDefaultModel) {
            Alert.alert(
              l10n.components.chatPalModelPickerSheet.confirmationTitle,
              t(l10n.components.chatPalModelPickerSheet.modelSwitchMessage, {
                modelName: palDefaultModel.name,
              }),
              [
                {
                  text: l10n.components.chatPalModelPickerSheet.keepButton,
                  style: 'cancel',
                },
                {
                  text: l10n.components.chatPalModelPickerSheet.switchButton,
                  onPress: () => {
                    modelStore.selectModel(palDefaultModel);
                  },
                },
              ],
            );
          }
        }
        onPalSelect?.(pal?.id);
        onClose();
      },
      [onPalSelect, onClose, l10n.components.chatPalModelPickerSheet],
    );

    const renderDisablePalItem = React.useCallback(() => {
      const noActivePal = !chatSessionStore.activePalId;
      if (noActivePal) {
        return null;
      }
      return (
        <Pressable
          key="disable-pal"
          style={styles.listItem}
          disabled={locked}
          onPress={() => handlePalSelect(undefined)}>
          <CloseIcon stroke={theme.colors.onSurface} />
          <View style={styles.itemContent}>
            <Text style={styles.itemTitle}>
              {l10n.components.chatPalModelPickerSheet.noPal}
            </Text>
            <Text style={styles.itemSubtitle}>
              {l10n.components.chatPalModelPickerSheet.disablePal}
            </Text>
          </View>
        </Pressable>
      );
    }, [
      styles,
      theme.colors.onSurface,
      l10n.components.chatPalModelPickerSheet.noPal,
      l10n.components.chatPalModelPickerSheet.disablePal,
      handlePalSelect,
      locked,
    ]);

    const renderModelItem = React.useCallback(
      (model: Model) => {
        const isActiveModel = model.id === modelStore.activeModelId;
        const modelSkills = getModelSkills(model)
          .flatMap(skill => skill.labelKey)
          .join(', ');
        return (
          <Pressable
            key={model.id}
            style={[styles.listItem, isActiveModel && styles.activeListItem]}
            disabled={locked}
            onPress={() => handleModelSelect(model)}>
            <View style={styles.itemContent}>
              <Text
                style={[
                  styles.itemTitle,
                  isActiveModel && styles.activeItemTitle,
                ]}>
                {model.name}
              </Text>
              {modelSkills && <ObservedSkillsDisplay model={model} />}
            </View>
          </Pressable>
        );
      },
      [styles, handleModelSelect, locked],
    );

    const getCapabilityText = React.useCallback(
      (pal: Pal): string => {
        if (pal.capabilities?.video) {
          return l10n.components.chatPalModelPickerSheet.videoType;
        }

        // TODO: Add support for other capabilities
        // Use assistant for now.
        return l10n.components.chatPalModelPickerSheet.assistantType;
      },
      [l10n.components.chatPalModelPickerSheet],
    );

    const renderPalItem = React.useCallback(
      (pal: (typeof palStore.pals)[0]) => {
        const isActivePal = pal.id === chatSessionStore.activePalId;
        return (
          <Pressable
            key={pal.id}
            style={[styles.listItem, isActivePal && styles.activeListItem]}
            disabled={locked}
            onPress={() => handlePalSelect(pal)}>
            <View style={styles.itemContent}>
              <View style={styles.itemTextContent}>
                <Text
                  style={[
                    styles.itemTitle,
                    isActivePal && styles.activeItemTitle,
                  ]}>
                  {pal.name}
                </Text>
                <Text
                  style={[
                    styles.itemSubtitle,
                    isActivePal && styles.activeItemSubtitle,
                  ]}>
                  {getCapabilityText(pal)}
                </Text>
              </View>
            </View>
          </Pressable>
        );
      },
      [
        styles.listItem,
        styles.activeListItem,
        styles.itemContent,
        styles.itemTextContent,
        styles.settingsButton,
        styles.itemTitle,
        styles.activeItemTitle,
        styles.itemSubtitle,
        styles.activeItemSubtitle,
        getCapabilityText,
        handlePalSelect,
        locked,
      ],
    );

    const reasoning = reasoningControls;
    const reasoningLabel = reasoning?.reasoningEffort;
    const effortLabels = l10n.components.modelSettingsSheet.effortLevels;
    const effortText = reasoningLabel && reasoningLabel in effortLabels
      ? effortLabels[reasoningLabel as keyof typeof effortLabels] : reasoningLabel;

    const modeRow = (label: string, description: string, value: boolean, disabled: boolean, onChange: () => void) => (
      <View style={styles.modeRow}>
        <View style={styles.modeCopy}>
          <Text variant="titleSmall">{label}</Text>
          <Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant}}>{description}</Text>
        </View>
        <Switch value={value} disabled={disabled} onValueChange={onChange} accessibilityLabel={label} />
      </View>
    );

    return (
      <Modal visible={isVisible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.overlay}>
          <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={ru ? 'Закрыть настройки' : 'Close settings'} />
          <View style={[styles.panel, {paddingBottom: Math.max(insets.bottom, 12)}]}>
            <View style={styles.panelHeader}>
              <Text variant="titleLarge" style={styles.panelTitle}>{ru ? 'Настройки чата' : 'Chat settings'}</Text>
              <IconButton icon="close" onPress={onClose} accessibilityLabel={ru ? 'Закрыть' : 'Close'} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.panelContent}>
              {modeRow(ru ? 'Агентный режим' : 'Agent mode', ru ? 'Инструменты устройства для локальной модели' : 'Device tools for local models', modes.agent && localModel, locked || !localModel, () => updateMode('agent'))}
              {modeRow(ru ? 'Интернет-поиск' : 'Web search', ru ? 'Подтверждение перед отправкой запроса' : 'Confirm before sending a request', modes.web, locked, () => updateMode('web'))}
              {reasoning?.showThinkingToggle && modeRow(
                ru ? 'Рассуждения' : 'Reasoning',
                reasoning.isThinkingEnabled && effortText ? effortText : ru ? 'Дополнительное обдумывание' : 'Extended reasoning',
                !!reasoning.isThinkingEnabled,
                locked,
                () => reasoning.onThinkingToggle?.(!reasoning.isThinkingEnabled),
              )}
              {reasoning?.showThinkingToggle && reasoning.supportsEffort && reasoning.isThinkingEnabled && (
                <Button compact disabled={locked} onPress={reasoning.onEffortCycle}>{ru ? 'Уровень рассуждений' : 'Reasoning effort'}: {effortText ?? '—'}</Button>
              )}
              <Divider style={styles.sectionDivider} />
              <Pressable disabled={locked} onPress={() => setSection(section === 'pals' ? null : 'pals')} style={styles.sectionHeader} accessibilityRole="button" accessibilityState={{expanded: section === 'pals', disabled: locked}}>
                <View style={styles.modeCopy}><Text variant="titleMedium">Pal</Text><Text variant="bodySmall" style={{color: theme.colors.onSurfaceVariant}}>{currentPal?.name ?? (ru ? 'Не выбран' : 'Not selected')}</Text></View>
                <IconButton icon={section === 'pals' ? 'chevron-up' : 'chevron-down'} disabled={locked} onPress={() => setSection(section === 'pals' ? null : 'pals')} />
              </Pressable>
              {section === 'pals' && <View style={styles.options}>{renderDisablePalItem()}{palStore.pals.map(renderPalItem)}</View>}
              <Divider style={styles.sectionDivider} />
              <Pressable disabled={locked} onPress={() => setSection(section === 'models' ? null : 'models')} style={styles.sectionHeader} accessibilityRole="button" accessibilityState={{expanded: section === 'models', disabled: locked}}>
                <View style={styles.modeCopy}><Text variant="titleMedium">{ru ? 'Модель' : 'Model'}</Text><Text variant="bodySmall" numberOfLines={2} style={{color: theme.colors.onSurfaceVariant}}>{modelStore.activeModel?.name ?? (ru ? 'Не выбрана' : 'Not selected')}</Text></View>
                <IconButton icon={section === 'models' ? 'chevron-up' : 'chevron-down'} disabled={locked} onPress={() => setSection(section === 'models' ? null : 'models')} />
              </Pressable>
              {section === 'models' && <View style={styles.options}>{modelStore.availableModels.map(renderModelItem)}</View>}
            </ScrollView>
            <Button mode="contained" style={styles.done} onPress={onClose}>{ru ? 'Готово' : 'Done'}</Button>
          </View>
        </View>
      </Modal>
    );
  },
);

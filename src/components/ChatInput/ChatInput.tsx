import * as React from 'react';
import {
  TextInput,
  type TextInputInstance,
  TextInputProps,
  View,
  Animated,
  TouchableOpacity,
  Alert,
  ScrollView,
  Image,
} from 'react-native';
import NativeLocalTerminal from '../../specs/NativeLocalTerminal';
import {pick} from '@react-native-documents/picker';
import {launchCamera, launchImageLibrary} from 'react-native-image-picker';
import {useCameraPermission} from 'react-native-vision-camera';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

import {observer} from 'mobx-react';
import {Icon, IconButton, Text} from 'react-native-paper';
import {agentModeStore} from '../../services/localAgent/modeStore';

import {hasVideoCapability} from '../../utils/pal-capabilities';

import {
  VideoRecorderIcon,
  PlusIcon,
} from '../../assets/icons';

import {useTheme, useVoiceCapture} from '../../hooks';

import {createStyles} from './styles';

import {
  asrStore,
  chatSessionStore,
  modelStore,
  palStore,
  uiStore,
  voiceModeStore,
} from '../../store';

import {MessageType, ModelOrigin} from '../../utils/types';
import {L10nContext, UserContext} from '../../utils';
import {t} from '../../locales';

import {
  SendButton,
  StopButton,
  Menu,
  VoiceChip,
  MicButton,
  VoiceRecordingBar,
  VoiceModeButton,
} from '..';

export interface ChatInputTopLevelProps {
  /** Whether the AI is currently streaming tokens */
  isStreaming?: boolean;
  /** Will be called on {@link SendButton} tap. Has {@link MessageType.PartialText} which can
   * be transformed to {@link MessageType.Text} and added to the messages list. */
  onSendPress: (message: MessageType.PartialText) => void;
  onStopPress?: () => void;
  onCancelEdit?: () => void;
  onPalBtnPress?: () => void;
  isStopVisible?: boolean;
  /** Controls the visibility behavior of the {@link SendButton} based on the
   * `TextInput` state. Defaults to `editing`. */
  sendButtonVisibilityMode?: 'always' | 'editing';
  textInputProps?: TextInputProps;
  isPickerVisible?: boolean;
  inputBackgroundColor?: string;
  /** External control for selected images (for edit mode) */
  defaultImages?: string[];
  onDefaultImagesChange?: (images: string[]) => void;

  /** Camera-specific props */
  isCameraActive?: boolean;
  onStartCamera?: () => void;
  /** For camera input, allows direct editing of the prompt text */
  promptText?: string;
  onPromptTextChange?: (text: string) => void;
  /** Whether to show the image upload button */
  showImageUpload?: boolean;
  isVisionEnabled?: boolean;
  /** Whether to show the thinking toggle button */
  showThinkingToggle?: boolean;
  /** Whether thinking mode is currently enabled */
  isThinkingEnabled?: boolean;
  /** Callback when thinking toggle is pressed */
  onThinkingToggle?: (enabled: boolean) => void;
  /** Append a voice transcript to the composer (never auto-sent). */
  appendTranscript?: (text: string) => void;
  /**
   * Opens voice mode; the empty composer then shows the voice button.
   * `focusInput` puts the cursor back in this composer.
   */
  onVoicePress?: (focusInput: () => void) => void;
  /** Whether the model supports graded reasoning effort (axis 2) */
  supportsEffort?: boolean;
  /** The graded effort value set, e.g. ['low','medium','high'] */
  effortValues?: string[];
  /** Currently selected reasoning effort (when graded) */
  reasoningEffort?: string;
  /** Callback to cycle the graded effort state (off -> values -> off) */
  onEffortCycle?: () => void;
}

export interface ChatInputAdditionalProps {
  /** Camera-specific props */
  isCameraActive?: boolean;
  onStartCamera?: () => void;
  /** For camera input, allows direct editing of the prompt text */
  promptText?: string;
  onPromptTextChange?: (text: string) => void;
  /** Whether to show the image upload button */
  showImageUpload?: boolean;
  /** Whether to show the thinking toggle button */
  showThinkingToggle?: boolean;
  /** Whether thinking mode is currently enabled */
  isThinkingEnabled?: boolean;
  /** Callback when thinking toggle is pressed */
  onThinkingToggle?: (enabled: boolean) => void;
  /** Whether the model supports graded reasoning effort (axis 2) */
  supportsEffort?: boolean;
  /** The graded effort value set, e.g. ['low','medium','high'] */
  effortValues?: string[];
  /** Currently selected reasoning effort (when graded) */
  reasoningEffort?: string;
  /** Callback to cycle the graded effort state (off -> values -> off) */
  onEffortCycle?: () => void;
}

export type ChatInputProps = ChatInputTopLevelProps & ChatInputAdditionalProps;

const hapticOptions = {
  enableVibrateFallback: true,
  ignoreAndroidSystemSettings: false,
};

/** Bottom bar input component with a text input, attachment and
 * send buttons inside. By default hides send button when text input is empty. */
export const ChatInput = observer(
  ({
    isStreaming = false,
    onSendPress,
    onStopPress,
    onCancelEdit,
    onPalBtnPress,
    isStopVisible,
    sendButtonVisibilityMode,
    textInputProps,
    isPickerVisible,
    isCameraActive = false,
    onStartCamera,
    promptText,
    onPromptTextChange,
    showImageUpload = false,
    isVisionEnabled = false,
    defaultImages,
    onDefaultImagesChange,
    showThinkingToggle = false,
    isThinkingEnabled = false,
    onThinkingToggle,
    appendTranscript,
    onVoicePress,
    supportsEffort = false,
    effortValues = [],
    reasoningEffort,
    onEffortCycle,
  }: ChatInputProps) => {
    const l10n = React.useContext(L10nContext);
    const theme = useTheme();
    const user = React.useContext(UserContext);
    const inputRef = React.useRef<TextInputInstance>(null);
    const focusInput = React.useCallback(() => inputRef.current?.focus(), []);
    // iOS keeps the old height when only `value` is cleared: react/react-native#56291
    const clearNativeText = () => inputRef.current?.clear();
    const editBarHeight = React.useRef(new Animated.Value(0)).current;
    const activePalId = chatSessionStore.activePalId;
    const currentActivePal = palStore.pals.find(pal => pal.id === activePalId);
    const modes=agentModeStore.getModes(chatSessionStore.activeSessionId,currentActivePal);
    const localModel=modelStore.activeModel?.origin!==ModelOrigin.REMOTE;
    const deviceModeAvailable=localModel||agentModeStore.cloudDeviceEnabled;
    const modesLocked=!agentModeStore.ready||modelStore.isGenerationBusy||!!isStopVisible;
    const updateMode=(key:'agent'|'web')=>agentModeStore.setModes(chatSessionStore.activeSessionId,{...modes,[key]:!modes[key]});

    const voiceCapture = useVoiceCapture({
      onTranscript: appendTranscript ?? (() => {}),
    });
    const isVoiceCaptureActive =
      asrStore.captureState === 'recording' ||
      asrStore.captureState === 'transcribing';

    // Camera permission hook from react-native-vision-camera
    const {hasPermission, requestPermission} = useCameraPermission();

    const hasActiveModel = !!modelStore.activeModelId;

    // Use `defaultValue` if provided
    const [text, setText] = React.useState(textInputProps?.defaultValue ?? '');
    // State for selected images - use external control when provided
    const [internalSelectedImages, setInternalSelectedImages] = React.useState<
      string[]
    >([]);
    const selectedImages = defaultImages ?? internalSelectedImages;
    const setSelectedImages =
      onDefaultImagesChange ?? setInternalSelectedImages;
    // State for image upload menu
    const [showImageUploadMenu, setShowImageUploadMenu] = React.useState(false);
    // State for showing "model not loaded" helper text
    const [showModelWarning, setShowModelWarning] = React.useState(false);
    const isEditMode = chatSessionStore.isEditMode;
    const isStopping = chatSessionStore.isStopping;

    const styles = createStyles({theme, isEditMode});

    // For camera input, use promptText if provided
    const isVideoCapable =
      currentActivePal && hasVideoCapability(currentActivePal);
    const value =
      isVideoCapable && promptText !== undefined
        ? promptText
        : (textInputProps?.value ?? text);

    React.useEffect(() => {
      if (isEditMode) {
        // Animate edit bar height
        Animated.spring(editBarHeight, {
          toValue: 28,
          useNativeDriver: false,
          friction: 8,
        }).start();
        // Focus input
        inputRef.current?.focus();
      } else {
        Animated.spring(editBarHeight, {
          toValue: 0,
          useNativeDriver: false,
          friction: 8,
        }).start();
        onCancelEdit?.();
      }
    }, [isEditMode, editBarHeight, onCancelEdit]);

    const handleChangeText = (newText: string) => {
      if (isVideoCapable && onPromptTextChange) {
        onPromptTextChange(newText);
      } else {
        setText(newText);
        textInputProps?.onChangeText?.(newText);
      }
    };

    const handleSend = () => {
      const trimmedValue = value.trim() || (selectedImages.length>0?(uiStore.language==='ru'?'Изображение':'Image'):'');
      if (trimmedValue) {
        // Check if model is loaded before sending
        if (!hasActiveModel) {
          // Trigger haptic feedback to indicate the action is blocked
          ReactNativeHapticFeedback.trigger(
            'notificationWarning',
            hapticOptions,
          );
          // Show warning helper text
          setShowModelWarning(true);
          // Auto-hide after 3 seconds
          setTimeout(() => setShowModelWarning(false), 3000);
          return;
        }

        clearNativeText();
        // Include imageUris in the message object
        onSendPress({
          text: trimmedValue,
          type: 'text',
          imageUris: selectedImages.length > 0 ? selectedImages : undefined,
        });
        setText('');
        // Clear selected images after sending
        setSelectedImages([]);
      }
    };

    // Handle plus button press to show image upload menu
    const handlePlusButtonPress = () => {
      setShowImageUploadMenu(true);
    };

    // Need to figure this out:
    // Handle taking a photo with the camera using react-native-image-picker
    // but with permission checking from react-native-vision-camera
    const handleTakePhoto = async () => {
      try {
        if (!hasPermission) {
          const permissionResult = await requestPermission();
          if (!permissionResult) {
            Alert.alert(
              l10n.camera.permissionTitle,
              l10n.camera.permissionMessage,
            );
            setShowImageUploadMenu(false);
            return;
          }
        }

        // Disable auto-release during camera operation
        // this is only needed on Android.
        modelStore.disableAutoRelease('camera-photo');

        const result = await launchCamera({
          mediaType: 'photo',
          quality: 0.8,
        });

        if (result.errorCode === 'camera_unavailable') {
          Alert.alert(l10n.camera.errorTitle, l10n.camera.noDevice);
        } else if (result.errorCode) {
          Alert.alert(
            l10n.errors.cameraErrorTitle,
            l10n.errors.cameraErrorMessage,
          );
        } else if (
          result.assets &&
          result.assets.length > 0 &&
          result.assets[0].uri
        ) {
          const newImages = [...selectedImages, result.assets[0].uri].slice(0,5);
          setSelectedImages(newImages);
        }
        setShowImageUploadMenu(false);
      } catch (error) {
        console.error('Error taking photo:', error);
        Alert.alert(
          l10n.errors.cameraErrorTitle,
          l10n.errors.cameraErrorMessage,
        );
      } finally {
        // Re-enable auto-release after camera operation
        modelStore.enableAutoRelease('camera-photo');
      }
    };

    // Handle selecting images from the gallery
    const handleSelectImages = async () => {
      try {
        // Disable auto-release during gallery operation
        // this is only needed on Android.
        modelStore.disableAutoRelease('image-gallery');

        const result = await launchImageLibrary({
          mediaType: 'photo',
          selectionLimit: 5, // Allow multiple images
          quality: 0.8,
        });

        if (result.assets && result.assets.length > 0) {
          const newUris = result.assets
            .filter(asset => asset.uri)
            .map(asset => asset.uri as string);

          if (newUris.length > 0) {
            const newImages = [...selectedImages, ...newUris].slice(0,5);
            setSelectedImages(newImages);
          }
        }
        setShowImageUploadMenu(false);
      } catch (error) {
        console.error('Error selecting images:', error);
        Alert.alert(
          l10n.errors.galleryErrorTitle,
          l10n.errors.galleryErrorMessage,
        );
      } finally {
        // Re-enable auto-release after gallery operation
        modelStore.enableAutoRelease('image-gallery');
      }
    };

    // User-initiated foreground clipboard access, no polling or passive collection.
    const handlePasteImage=async()=>{
      setShowImageUploadMenu(false);
      try{
        if(!NativeLocalTerminal?.pasteImage)throw Error('Install the full updated Android APK');
        if(selectedImages.length>=5)throw Error('Select at most five images per message');
        const result=JSON.parse(await NativeLocalTerminal.pasteImage());
        if(typeof result.uri!=='string')throw Error('No accessible image in clipboard');
        setSelectedImages([...selectedImages,result.uri]);
      }catch(e){Alert.alert('Clipboard',e instanceof Error?e.message:String(e));}
    };
    const handleWindowImage=async()=>{
      setShowImageUploadMenu(false);
      try{
        if(!NativeLocalTerminal?.screenImage)throw Error('Install the full updated Android APK');
        if(!agentModeStore.capabilities.apps)throw Error('Android apps capability disabled');
        if(selectedImages.length>=5)throw Error('Select at most five images per message');
        const status=JSON.parse(await NativeLocalTerminal.screenStatus());
        if(!status.service_enabled||!status.armed)throw Error('Enable Accessibility and choose an app in Agent settings, then keep it visible in split screen or floating window.');
        const result=JSON.parse(await NativeLocalTerminal.screenImage());
        if(typeof result.uri!=='string')throw Error('Window capture failed');
        setSelectedImages([...selectedImages,result.uri]);
      }catch(e){Alert.alert('Screen',e instanceof Error?e.message:String(e));}
    };
    const handleImportText=async()=>{
      setShowImageUploadMenu(false);
      modelStore.disableAutoRelease('attachment-picker');
      try{
        if(!NativeLocalTerminal?.readTextAttachment)throw Error('Install the full updated Android APK');
        const [file]=await pick({allowMultiSelection:false,type:['text/*','application/json','application/xml']});
        if(!file)return;
        const result=JSON.parse(await NativeLocalTerminal.readTextAttachment(file.uri));
        if(typeof result.text!=='string')throw Error('Text import failed');
        // Explicit preview in the editable draft, not automatic upload.
        handleChangeText(value+'\n\n[Imported file: '+(file.name??'text').replace(/[\r\n]/g,' ') +']\n'+result.text+'\n[End imported file]');
      }catch(e){if((e as {code?:string})?.code!=='OPERATION_CANCELED')Alert.alert('File',e instanceof Error?e.message:String(e));}
      finally{modelStore.enableAutoRelease('attachment-picker');}
    };

    // Remove an image from the selection
    const handleRemoveImage = (index: number) => {
      const newImages = [...selectedImages];
      newImages.splice(index, 1);
      setSelectedImages(newImages);
    };

    const handleCancel = () => {
      clearNativeText();
      setText('');
      onCancelEdit?.();
    };

    const isSendButtonVisible =
      !isStreaming &&
      !isStopVisible &&
      user &&
      !isVideoCapable && // Hide send button for video-capable pals
      (sendButtonVisibilityMode === 'always' || value.trim() || selectedImages.length>0);
    const isSendButtonEnabled =
      (value.trim().length > 0 || selectedImages.length>0) && hasActiveModel && !isStopping;
    const isVoiceModeButtonVisible =
      !!onVoicePress &&
      voiceModeStore.supported &&
      !value.trim() &&
      selectedImages.length === 0 &&
      !isEditMode &&
      !isVideoCapable &&
      !isStopVisible &&
      !isVoiceCaptureActive;
    const sendButtonOpacity = isSendButtonEnabled ? 1 : 0.4;

    const onSurfaceColor = currentActivePal?.color?.[0] || theme.colors.text;
    const onSurfaceColorVariant = onSurfaceColor + '55'; // for disabled state or placeholder text
    // // Plus button state
    const isPlusButtonEnabled = !isStreaming && !isStopVisible && (isVisionEnabled || !!NativeLocalTerminal?.readTextAttachment);
    const plusColor = isPlusButtonEnabled
      ? onSurfaceColor
      : onSurfaceColorVariant;

    // Localize the current graded-effort tier through the same table the
    // model-settings chips use; fall back to the raw token for an unlisted one.
    const effortLevelLabels = l10n.components.modelSettingsSheet.effortLevels;
    const localizedEffort =
      reasoningEffort && reasoningEffort in effortLevelLabels
        ? effortLevelLabels[reasoningEffort as keyof typeof effortLevelLabels]
        : reasoningEffort;

    const ru = uiStore.language === 'ru';
    const modeButton = (icon: string, label: string, active: boolean, disabled: boolean, onPress: () => void, testID: string) => (
      <TouchableOpacity
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{selected: active, disabled}}
        disabled={disabled}
        onPress={onPress}
        activeOpacity={0.75}
        style={[
          styles.quickModeButton,
          {
            backgroundColor: active ? theme.colors.primary : 'transparent',
            borderColor: active ? theme.colors.primary : theme.colors.outlineVariant,
            opacity: disabled && !active ? 0.5 : 1,
          },
        ]}>
        <Icon source={icon} size={21} color={active ? theme.colors.onPrimary : theme.colors.onSurfaceVariant} />
      </TouchableOpacity>
    );

    return (
      <View style={styles.container}>
        <View style={styles.inputContainer}>
          {/* Edit Bar (when in edit mode) */}
          {isEditMode && (
            <Animated.View
              style={[
                styles.editBar,
                {
                  height: editBarHeight,
                },
              ]}>
              <Text variant="labelSmall" style={styles.editBarText}>
                Editing message
              </Text>
              <IconButton
                icon="close"
                size={16}
                onPress={handleCancel}
                style={styles.editBarButton}
                iconColor={theme.colors.onSurfaceVariant}
              />
            </Animated.View>
          )}

          {/* Image Preview Section */}
          {selectedImages.length > 0 && (
            <View
              style={[
                styles.imagePreviewContainer,
                isEditMode && styles.imagePreviewContainerEditMode,
              ]}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.imageScrollContent}>
                {selectedImages.map((uri, index) => (
                  <View key={`${uri}-${index}`} style={styles.imageContainer}>
                    <Image
                      source={{uri}}
                      style={styles.previewImage}
                      accessibilityLabel={`Image preview ${index + 1} of ${
                        selectedImages.length
                      }`}
                    />
                    <IconButton
                      icon="close-circle"
                      size={20}
                      iconColor={theme.colors.error}
                      style={styles.removeImageButton}
                      onPress={() => handleRemoveImage(index)}
                      accessibilityLabel={`Remove image ${index + 1}`}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Text Input Area (Top Row) */}
          <View
            style={[
              styles.textInputArea,
              {
                paddingTop: isEditMode
                  ? selectedImages.length > 0
                    ? 8 // Reduced padding when images present in edit mode
                    : 48 // Edit bar height (28px) + normal padding (20px)
                  : selectedImages.length > 0
                    ? 0
                    : 20,
              },
            ]}>
            {/* Subtle Prompt Label for Video Pals */}
            {isVideoCapable && (
              <Text
                variant="labelSmall"
                style={[styles.promptLabel, {color: onSurfaceColorVariant}]}>
                {l10n.palsScreen.prompt}:
              </Text>
            )}
            <TextInput
              ref={inputRef}
              multiline
              placeholder={
                isVideoCapable
                  ? l10n.video.promptPlaceholder
                  : l10n.components.chatInput.inputPlaceholder
              }
              placeholderTextColor={onSurfaceColorVariant}
              underlineColorAndroid="transparent"
              {...textInputProps}
              style={[
                styles.input,
                textInputProps?.style,
                {
                  color: onSurfaceColor,
                },
                isVideoCapable && styles.inputWithLabel,
              ]}
              onChangeText={handleChangeText}
              value={value}
              editable={
                isVideoCapable
                  ? !isStreaming && !isCameraActive
                  : textInputProps?.editable !== false
              }
              testID="chat-input"
              accessibilityLabel="Message input"
            />
          </View>

          {/* Control Bar (Bottom Row) */}
          {isVoiceCaptureActive ? (
            <VoiceRecordingBar
              onCancel={voiceCapture.cancel}
              onStop={voiceCapture.stop}
            />
          ) : (
            <View style={styles.controlBar}>
              {/* Left Controls */}
              <View style={styles.leftControls}>
                {/* Plus Button for Image Upload (only for regular chat) */}
                {showImageUpload && !isVideoCapable && (
                  <Menu
                    visible={showImageUploadMenu}
                    onDismiss={() => setShowImageUploadMenu(false)}
                    anchorPosition="top"
                    anchor={
                      <TouchableOpacity
                        style={styles.plusButton}
                        disabled={!isPlusButtonEnabled}
                        onPress={
                          isPlusButtonEnabled ? handlePlusButtonPress : () => {}
                        }
                        accessibilityLabel="Add image"
                        accessibilityRole="button">
                        <PlusIcon width={20} height={20} stroke={plusColor} />
                      </TouchableOpacity>
                    }>
                    <Menu.Item
                      label={l10n.camera?.takePhoto || 'Camera'}
                      icon="camera"
                      onPress={()=>isVisionEnabled?void handleTakePhoto():Alert.alert('Image','Select a vision-capable model first')}
                    />
                    <Menu.Item
                      label={l10n.common?.gallery || 'Gallery'}
                      icon="image"
                      onPress={()=>isVisionEnabled?void handleSelectImages():Alert.alert('Image','Select a vision-capable model first')}
                    />
                    {NativeLocalTerminal?.pasteImage&&isVisionEnabled?<Menu.Item label={ru?'Вставить изображение':'Paste image'} icon="clipboard-outline" onPress={handlePasteImage}/>:null}
                    {NativeLocalTerminal?.readTextAttachment?<Menu.Item label={ru?'Файл (текст в сообщение)':'File (import text)'} icon="paperclip" onPress={handleImportText}/>:null}
                    {NativeLocalTerminal?.screenImage&&isVisionEnabled&&agentModeStore.capabilities.apps?<Menu.Item label={ru?'Снимок выбранного приложения':'Capture selected app'} icon="monitor" onPress={handleWindowImage}/>:null}
                  </Menu>
                )}

                {onPalBtnPress && modeButton('tune', ru ? 'Настройки чата' : 'Chat settings', !!isPickerVisible, false, onPalBtnPress, 'pal-selector')}
                {modeButton('robot-outline', ru ? 'Агентный режим' : 'Agent mode', modes.agent && deviceModeAvailable, modesLocked || !deviceModeAvailable, () => updateMode('agent'), 'chat-agent-toggle')}
                {modeButton('web', ru ? 'Интернет-поиск' : 'Web search', modes.web, modesLocked, () => updateMode('web'), 'chat-web-toggle')}
                {showThinkingToggle && !isCameraActive && modeButton(
                  'brain',
                  (ru ? 'Рассуждения' : 'Reasoning') + (isThinkingEnabled && localizedEffort ? ': ' + localizedEffort : ''),
                  isThinkingEnabled,
                  modesLocked,
                  () => supportsEffort && effortValues.length > 0 ? onEffortCycle?.() : onThinkingToggle?.(!isThinkingEnabled),
                  'chat-thinking-toggle',
                )}
              </View>

              {/* Right Controls */}
              <View style={styles.rightControls}>
                {/* Helper text for model not loaded */}
                {showModelWarning && !hasActiveModel && (
                  <View style={styles.helperTextContainer}>
                    <Text variant="bodySmall" style={styles.helperText}>
                      {l10n.chat.cannotSendWithoutModel}
                    </Text>
                  </View>
                )}

                {/* Voice chip (TTS) — always present so users can stop
                  audio independently of text generation. Self-gates:
                  returns null when TTS is unavailable. */}
                <VoiceChip />

                {/* Voice input (ASR) mic. Self-gates: returns null when voice
                  input is unavailable. */}
                {appendTranscript && (
                  <MicButton
                    onStart={voiceCapture.start}
                    style={styles.micBeforeSend}
                  />
                )}

                {/* Send/Stop Button */}
                {isStopVisible ? (
                  <StopButton color={onSurfaceColor} onPress={onStopPress} />
                ) : isVideoCapable && !isCameraActive ? (
                  /* Compact Start Video Button for Video Pals */
                  <TouchableOpacity
                    style={[
                      styles.compactVideoButton,
                      {
                        backgroundColor: onSurfaceColor,
                      },
                    ]}
                    onPress={onStartCamera}
                    accessibilityLabel="Start video analysis"
                    accessibilityRole="button">
                    <VideoRecorderIcon
                      width={16}
                      height={16}
                      stroke="white"
                      strokeWidth={2}
                    />
                    <Text style={styles.compactButtonText}>
                      {l10n.video.startCamera}
                    </Text>
                  </TouchableOpacity>
                ) : isVoiceModeButtonVisible ? (
                  <VoiceModeButton onPress={() => onVoicePress?.(focusInput)} />
                ) : (
                  isSendButtonVisible && (
                    <View
                      style={{opacity: sendButtonOpacity}}
                      pointerEvents="box-none">
                      <SendButton
                        color={onSurfaceColor}
                        onPress={handleSend}
                        touchableOpacityProps={{
                          disabled: isStopping,
                          accessibilityState: {disabled: isStopping},
                        }}
                      />
                    </View>
                  )
                )}
              </View>
            </View>
          )}
        </View>
      </View>
    );
  },
);

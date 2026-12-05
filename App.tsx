import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StatusBar, Switch,
  StyleSheet, Text, TextInput, View,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { requireOptionalNativeModule } from "expo";
import * as SplashScreen from "expo-splash-screen";
import { ChakraPetch_600SemiBold } from "@expo-google-fonts/chakra-petch";
import { IBMPlexSans_400Regular } from "@expo-google-fonts/ibm-plex-sans";
import { IBMPlexMono_400Regular } from "@expo-google-fonts/ibm-plex-mono";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Clipboard from "expo-clipboard";
import { createAudioPlayer } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { fetch } from "expo/fetch";

import { Background } from "./src/Background";
import { Core, Mode } from "./src/Core";
import { colors, fonts } from "./src/theme";
import { LoadingScreen } from "./src/LoadingScreen";

type Msg = {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  attachments?: Attachment[];
  feedback?: "like" | "dislike";
};
type Attachment = { id: string; uri: string; name: string; kind: "image" | "file"; mimeType?: string };
type AttachmentAction = "camera" | "photos" | "files";
type Chat = { id: string; title: string; createdAt: number; updatedAt: number; messages: Msg[] };
type ChatState = { chats: Chat[]; activeChatId: string };

let chatSequence = 0;
const createChat = (): Chat => {
  const now = Date.now();
  return {
    id: `${now}-${++chatSequence}`,
    title: "New conversation",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
};

function getChatTitle(message: string, attachments: Attachment[]) {
  const title = message.trim() || attachments[0]?.name || "New conversation";
  return title.length > 32 ? `${title.slice(0, 29)}...` : title;
}

function formatTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

const STATUS: Record<Mode, string> = {
  idle: "Standing by",
  listening: "Listening",
  thinking: "Processing",
  speaking: "Responding",
};

const HOME_ACTIONS = [
  {
    type: "prompt",
    code: "STRATEGY",
    title: "Daily briefing",
    detail: "Set priorities and map out the day.",
    prompt: "Help me plan my day. Ask what I need to get done and how much time I have.",
  },
  {
    type: "prompt",
    code: "COMMS",
    title: "Compose a message",
    detail: "Find the right words and tone.",
    prompt: "Help me draft a polished message. Ask who it is for and what I need to say.",
  },
  {
    type: "prompt",
    code: "KNOWLEDGE",
    title: "Decode a topic",
    detail: "Clear answers, without the jargon.",
    prompt: "Teach me a topic clearly and simply. Ask what I would like to understand.",
  },
  {
    type: "attachment",
    code: "SCANNER",
    title: "Inspect a file",
    detail: "Pull useful insight from a document or image.",
  },
] as const;

const API = process.env.EXPO_PUBLIC_TTS_URL; // one server handles /chat and /speak

void SplashScreen.preventAutoHideAsync();

type SpeechRecognitionModule = {
  requestPermissionsAsync(): Promise<{ granted: boolean }>;
  start(options: { lang: string; interimResults: boolean; continuous: boolean }): void;
  stop(): void;
  abort(): void;
  addListener(eventName: "result", listener: (event: { results: { transcript: string }[] }) => void): { remove(): void };
  addListener(eventName: "end", listener: () => void): { remove(): void };
  addListener(eventName: "error", listener: (event: { error: string; message?: string }) => void): { remove(): void };
};

const SpeechRecognition = requireOptionalNativeModule<SpeechRecognitionModule>("ExpoSpeechRecognition");

const MOCK_REPLIES = [
  "Certainly, sir. This is a local mock reply — the interface is fully working, there is simply no AI behind it yet. Wire up a backend whenever you are ready.",
  "Of course. Here is the short version: start with the hardest task, protect an hour of focus, and leave email for later. Dry advice, but reliable.",
  "Noted. I would elaborate, but I am running in demonstration mode with no connection to a language model.",
];
let replyIdx = 0;
const nextReply = () => MOCK_REPLIES[replyIdx++ % MOCK_REPLIES.length];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useClock() {
  const [t, setT] = useState<Date | null>(null);
  useEffect(() => {
    setT(new Date());
    const id = setInterval(() => setT(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

function Pulse({ color }: { color: string }) {
  // simple status dot
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

function AttachmentIcon({ type }: { type: AttachmentAction }) {
  if (type === "camera") {
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.7}>
        <Path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
        <Rect x="9" y="10" width="6" height="6" rx="3" />
      </Svg>
    );
  }
  if (type === "photos") {
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.7}>
        <Rect x="3" y="4" width="18" height="16" rx="2" />
        <Circle cx="8" cy="9" r="1.5" />
        <Path d="m4 17 5-5 4 4 3-3 4 4" />
      </Svg>
    );
  }
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.7}>
      <Path d="M6 3h8l4 4v14H6zM14 3v5h5M9 13h6M9 17h6" />
    </Svg>
  );
}

function Jarvis() {
  const insets = useSafeAreaInsets();
  const [chatState, setChatState] = useState<ChatState>(() => {
    const initialChat = createChat();
    return { chats: [initialChat], activeChatId: initialChat.id };
  });
  const { chats, activeChatId } = chatState;
  const activeChat = chats.find((chat) => chat.id === activeChatId);
  const messages = activeChat?.messages ?? [];
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editedChatTitle, setEditedChatTitle] = useState("");
  const [mode, setMode] = useState<Mode>("idle");
  const [voiceOut, setVoiceOut] = useState(true);
  const [speechInput, setSpeechInput] = useState(true);
  const [playingMessageKey, setPlayingMessageKey] = useState<string | null>(null);
  const [copiedMessageKey, setCopiedMessageKey] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const finalText = useRef("");
  const modeRef = useRef<Mode>("idle");
  modeRef.current = mode;
  const voiceRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const clock = useClock();

  const speechStarting = useRef(false);
  useEffect(() => {
    if (!SpeechRecognition) return;
    const subscriptions = [
      SpeechRecognition.addListener("result", (event) => {
        const transcript = event.results[0]?.transcript.trim();
        if (transcript) setInput(transcript);
      }),
      SpeechRecognition.addListener("end", () => {
        setMode((current) => current === "listening" ? "idle" : current);
      }),
      SpeechRecognition.addListener("error", (event) => {
        setMode("idle");
        if (event.error !== "aborted") {
          Alert.alert("Speech recognition error", event.message || "Please try speaking again.");
        }
      }),
    ];
    return () => {
      subscriptions.forEach((subscription) => subscription.remove());
      SpeechRecognition.abort();
    };
  }, []);

  useEffect(() => () => {
    voiceRef.current?.remove();
  }, []);

const send = useCallback(async (text: string, sentAttachments: Attachment[] = attachments) => {
  const q = text.trim();
  if ((!q && sentAttachments.length === 0) || modeRef.current === "thinking") return;
  const next: Msg[] = [...messages, { role: "user", content: q, timestamp: Date.now(), attachments: sentAttachments }];
  const chatId = activeChatId;
  const title = messages.length === 0 && activeChat?.title === "New conversation"
    ? getChatTitle(q, sentAttachments)
    : activeChat?.title;

  let assistantTimestamp = Date.now();
  const setAssistant = (content: string) => {
    const timestamp = Date.now();
    assistantTimestamp = timestamp;
    setChatState((current) => ({
      ...current,
      chats: current.chats.map((chat) =>
        chat.id === chatId
          ? {
              ...chat,
              title: title ?? chat.title,
              updatedAt: timestamp,
              messages: [...next, { role: "assistant", content, timestamp }],
            }
          : chat
      ),
    }));
  };

  setAssistant("");
  setInput("");
  setAttachments([]);
  setAttachmentMenuOpen(false);
  voiceRef.current?.remove();
  voiceRef.current = null;
  setPlayingMessageKey(null);
  setMode("thinking");

  let reply = "";
  if (!API) {
    // no server configured: canned reply
    await sleep(900);
    for (const word of nextReply().split(" ")) {
      reply += (reply ? " " : "") + word;
      setAssistant(reply);
      await sleep(45);
    }
  } else {
    try {
      const attachmentPayload = await Promise.all(sentAttachments.map(async (attachment) => {
        const info = await FileSystem.getInfoAsync(attachment.uri);
        if (!info.exists || ("size" in info && typeof info.size === "number" && info.size > 12 * 1024 * 1024)) {
          throw new Error(`${attachment.name} is too large. Maximum size is 12 MB.`);
        }
        const data = await FileSystem.readAsStringAsync(attachment.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const mimeType = attachment.mimeType || (
          /\.png$/i.test(attachment.name) ? "image/png"
            : /\.gif$/i.test(attachment.name) ? "image/gif"
              : /\.webp$/i.test(attachment.name) ? "image/webp"
                : /\.pdf$/i.test(attachment.name) ? "application/pdf"
                  : "application/octet-stream"
        );
        return { id: attachment.id, name: attachment.name, mimeType, data };
      }));
      const res = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(-20).map((m) => ({
            role: m.role,
            content:
              m.content ||
              (m.attachments?.length ? `[Attached: ${m.attachments.map((a) => a.name).join(", ")}]` : ""),
            attachments: m.role === "user" && m.attachments?.length
              ? m.attachments.map((a) => attachmentPayload.find((item) => item.id === a.id) || {
                  name: a.name,
                  mimeType: a.mimeType,
                })
              : undefined,
          })),
        }),
      });
      if (!res.ok || !res.body) {
        reply =
          res.status === 429
            ? "Too many requests at once, sir. Give me a moment and try again."
            : "I couldn't reach my core systems. Please try again.";
      } else {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          reply += dec.decode(value, { stream: true });
          setAssistant(reply);
        }
      }
    } catch (error) {
      reply = error instanceof Error
        ? error.message
        : "Connection lost. Please check your network and try again.";
    }
    setAssistant(reply);
  }

  if (voiceOut && API && reply) {
    setMode("speaking");
    try {
      const player = createAudioPlayer({ uri: `${API}/speak?text=${encodeURIComponent(reply)}` });
      voiceRef.current = player;
      setPlayingMessageKey(`${chatId}:${assistantTimestamp}`);
      player.addListener("playbackStatusUpdate", (st) => {
        if (voiceRef.current !== player) return;
        if (st.error || st.didJustFinish) {
          voiceRef.current = null;
          setPlayingMessageKey(null);
          setMode((current) => current === "speaking" ? "idle" : current);
          player.remove();
          if (st.error) Alert.alert("Could not play response", st.error);
        }
      });
      player.play();
      return;
    } catch (error) {
      voiceRef.current?.remove();
      voiceRef.current = null;
      setPlayingMessageKey(null);
      Alert.alert(
        "Could not play response",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  } else if (voiceOut && !API) {
    setMode("speaking"); // visual only without a server
    await sleep(Math.min(4000, reply.length * 25));
  }
  setMode("idle");
}, [activeChat?.title, activeChatId, attachments, messages, voiceOut]);

  function startNewChat() {
    if (mode === "thinking") return;
    cancelEditingChat();
    if (messages.length === 0 && !input.trim() && attachments.length === 0) {
      setMenuOpen(false);
      return;
    }
    const chat = createChat();
    setChatState((current) => ({ chats: [chat, ...current.chats], activeChatId: chat.id }));
    setInput("");
    setAttachments([]);
    setAttachmentMenuOpen(false);
    if (mode === "listening") SpeechRecognition?.abort();
    setMode("idle");
    setMenuOpen(false);
  }

  function openChat(chatId: string) {
    if (mode === "thinking") return;
    cancelEditingChat();
    setChatState((current) => ({ ...current, activeChatId: chatId }));
    setInput("");
    setAttachments([]);
    setAttachmentMenuOpen(false);
    if (mode === "listening") SpeechRecognition?.abort();
    setMode("idle");
    setMenuOpen(false);
  }

  function clearActiveChat() {
    if (mode === "thinking" || messages.length === 0) return;
    Alert.alert("Clear conversation?", "All messages in this conversation will be removed.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => {
          setChatState((current) => ({
            ...current,
            chats: current.chats.map((chat) =>
              chat.id === activeChatId
                ? { ...chat, title: "New conversation", updatedAt: Date.now(), messages: [] }
                : chat
            ),
          }));
          setInput("");
          setAttachments([]);
          setAttachmentMenuOpen(false);
          setMenuOpen(false);
        },
      },
    ]);
  }

  function clearAllChats() {
    if (mode === "thinking") return;
    const hasMessages = chats.some((chat) => chat.messages.length > 0);
    if (!hasMessages) return;
    Alert.alert("Clear all conversations?", "Every saved conversation on this device will be deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear all",
        style: "destructive",
        onPress: () => {
          const chat = createChat();
          setChatState({ chats: [chat], activeChatId: chat.id });
          setInput("");
          setAttachments([]);
          setAttachmentMenuOpen(false);
          setSettingsOpen(false);
        },
      },
    ]);
  }

  function startEditingChat(chat: Chat) {
    setEditingChatId(chat.id);
    setEditedChatTitle(chat.title);
  }

  function saveChatTitle(chatId: string) {
    const title = editedChatTitle.trim();
    if (!title) {
      Alert.alert("Title required", "Enter a name for this conversation.");
      return;
    }
    setChatState((current) => ({
      ...current,
      chats: current.chats.map((chat) => chat.id === chatId ? { ...chat, title } : chat),
    }));
    setEditingChatId(null);
    setEditedChatTitle("");
  }

  function cancelEditingChat() {
    setEditingChatId(null);
    setEditedChatTitle("");
  }

  function deleteChat(chatId: string, title: string) {
    if (mode === "thinking") return;
    Alert.alert("Delete conversation?", `“${title}” will be permanently deleted.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          const replacementChat = createChat();
          setChatState((current) => {
            const remainingChats = current.chats.filter((chat) => chat.id !== chatId);
            if (remainingChats.length === 0) {
              return { chats: [replacementChat], activeChatId: replacementChat.id };
            }
            return {
              chats: remainingChats,
              activeChatId: current.activeChatId === chatId ? remainingChats[0].id : current.activeChatId,
            };
          });
          if (activeChatId === chatId) {
            setInput("");
            setAttachments([]);
            setAttachmentMenuOpen(false);
            SpeechRecognition?.abort();
            setMode("idle");
          }
        },
      },
    ]);
  }

  async function addAttachment(action: AttachmentAction) {
    setAttachmentMenuOpen(false);
    try {
      if (action === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Camera access needed", "Allow camera access to take a photo for your message.");
          return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 });
        if (!result.canceled) {
          setAttachments((current) => [
            ...current,
            ...result.assets.map((asset) => ({
              id: `${Date.now()}-${asset.uri}`,
              uri: asset.uri,
              name: asset.fileName ?? "Camera photo",
              kind: "image" as const,
              mimeType: asset.mimeType ?? "image/jpeg",
            })),
          ]);
        }
        return;
      }

      if (action === "photos") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Photo access needed", "Allow photo access to choose images for your message.");
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          allowsMultipleSelection: true,
          quality: 0.8,
        });
        if (!result.canceled) {
          setAttachments((current) => [
            ...current,
            ...result.assets.map((asset) => ({
              id: `${Date.now()}-${asset.uri}`,
              uri: asset.uri,
              name: asset.fileName ?? "Photo",
              kind: "image" as const,
              mimeType: asset.mimeType ?? "image/jpeg",
            })),
          ]);
        }
        return;
      }

      const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
      if (!result.canceled) {
        setAttachments((current) => [
          ...current,
          ...result.assets.map((asset) => ({
            id: `${Date.now()}-${asset.uri}`,
            uri: asset.uri,
            name: asset.name,
            kind: "file" as const,
            mimeType: asset.mimeType ?? undefined,
          })),
        ]);
      }
    } catch (error) {
      Alert.alert(
        "Could not add attachment",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  }

  async function toggleListen() {
    if (!speechInput) {
      Alert.alert(
        "Speech input disabled",
        "Enable speech input in Settings to dictate messages."
      );
      return;
    }
    if (!SpeechRecognition) {
      Alert.alert(
        "Use keyboard dictation",
        "In Expo Go, tap the microphone on your device keyboard to dictate.",
        [{ text: "OK", onPress: () => inputRef.current?.focus() }]
      );
      return;
    }
    if (mode === "listening") {
      SpeechRecognition.stop();
      return;
    }
    if (speechStarting.current || mode === "thinking") return;
    speechStarting.current = true;
    try {
      const permission = await SpeechRecognition.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Microphone access needed", "Allow microphone and speech recognition access to dictate a message.");
        return;
      }
      setInput("");
      setMode("listening");
      SpeechRecognition.start({
        lang: "en-US",
        interimResults: true,
        continuous: false,
      });
    } catch (error) {
      setMode("idle");
      Alert.alert(
        "Could not start speech recognition",
        error instanceof Error ? error.message : "Please try again."
      );
    } finally {
      speechStarting.current = false;
    }
  }

  function toggleFeedback(timestamp: number, feedback: "like" | "dislike") {
    setChatState((current) => ({
      ...current,
      chats: current.chats.map((chat) => chat.id !== activeChatId ? chat : {
        ...chat,
        messages: chat.messages.map((message) =>
          message.role === "assistant" && message.timestamp === timestamp
            ? { ...message, feedback: message.feedback === feedback ? undefined : feedback }
            : message
        ),
      }),
    }));
  }

  async function copyAssistantResponse(messageKey: string, content: string) {
    try {
      await Clipboard.setStringAsync(content);
      setCopiedMessageKey(messageKey);
    } catch (error) {
      Alert.alert(
        "Could not copy response",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  }

  function playAssistantResponse(messageKey: string, content: string) {
    if (!API) {
      Alert.alert("Voice replay unavailable", "Configure the voice server to replay responses aloud.");
      return;
    }
    if (modeRef.current === "thinking") return;

    if (voiceRef.current && playingMessageKey === messageKey) {
      const currentPlayer = voiceRef.current;
      voiceRef.current = null;
      currentPlayer.remove();
      setPlayingMessageKey(null);
      setMode((current) => current === "speaking" ? "idle" : current);
      return;
    }

    const previousPlayer = voiceRef.current;
    voiceRef.current = null;
    previousPlayer?.remove();

    try {
      const player = createAudioPlayer({ uri: `${API}/speak?text=${encodeURIComponent(content)}` });
      voiceRef.current = player;
      setPlayingMessageKey(messageKey);
      setMode("speaking");

      const finish = (error?: string) => {
        if (voiceRef.current !== player) return;
        voiceRef.current = null;
        setPlayingMessageKey(null);
        setMode((current) => current === "speaking" ? "idle" : current);
        player.remove();
        if (error) Alert.alert("Could not play response", error);
      };

      player.addListener("playbackStatusUpdate", (status) => {
        if (status.error) finish(status.error);
        else if (status.didJustFinish) finish();
      });
      player.play();
    } catch (error) {
      voiceRef.current?.remove();
      voiceRef.current = null;
      setPlayingMessageKey(null);
      setMode((current) => current === "speaking" ? "idle" : current);
      Alert.alert(
        "Could not play response",
        error instanceof Error ? error.message : "Please try again."
      );
    }
  }

  const empty = messages.length === 0;
  const hh = clock ? clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--";
  const ss = clock ? String(clock.getSeconds()).padStart(2, "0") : "--";
  const greeting = clock
    ? clock.getHours() < 12 ? "Good morning, sir." : clock.getHours() < 18 ? "Good afternoon, sir." : "Good evening, sir."
    : "Welcome.";

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <Background />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "android" ? -32 : insets.top}
      >
        <SafeAreaView style={{ flex: 1 }}>
          {/* Status bar */}
          <View style={styles.header}>
            <View style={styles.headerStart}>
              <Pressable
                onPress={() => setMenuOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Open menu"
                style={styles.menuButton}
              >
                <Svg width={21} height={21} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.8}>
                  <Path d="M4 6h16M4 12h16M4 18h16" />
                </Svg>
              </Pressable>
              <View style={styles.row}>
                <Pulse color={mode === "idle" ? colors.primary : colors.warn} />
                <Text style={styles.mono}>{STATUS[mode].toUpperCase()}</Text>
              </View>
            </View>
            <Text style={[styles.mono, { color: colors.foreground }]}>
              {hh}<Text style={{ color: colors.mutedForeground }}>:{ss}</Text>
            </Text>
          </View>

          <Modal
            visible={menuOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setMenuOpen(false)}
          >
            <View style={styles.menuOverlay}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={() => setMenuOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
              />
              <SafeAreaView style={styles.menuDrawer}>
                <View style={styles.menuHeading}>
                  <Text style={[styles.title, styles.menuTitle]}>J.A.R.V.I.S</Text>
                  <Text style={[styles.mono, styles.menuSubtitle]}>PERSONAL ASSISTANT</Text>
                </View>
                <Pressable
                  onPress={startNewChat}
                  disabled={mode === "thinking"}
                  accessibilityRole="button"
                  accessibilityLabel="Start a new conversation"
                  style={[styles.menuItem, mode === "thinking" && styles.menuItemDisabled]}
                >
                  <Text style={styles.menuItemIcon}>+</Text>
                  <Text style={styles.menuItemText}>New conversation</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Open settings"
                  style={styles.menuItem}
                >
                  <Text style={styles.menuItemIcon}>SET</Text>
                  <Text style={styles.menuItemText}>Settings</Text>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.mutedForeground} strokeWidth={1.8}>
                    <Path d="m9 18 6-6-6-6" />
                  </Svg>
                </Pressable>
                <Pressable
                  onPress={clearActiveChat}
                  disabled={mode === "thinking" || messages.length === 0}
                  accessibilityRole="button"
                  accessibilityLabel="Clear current conversation"
                  style={[
                    styles.menuItem,
                    (mode === "thinking" || messages.length === 0) && styles.menuItemDisabled,
                  ]}
                >
                  <Text style={styles.menuItemIcon}>CLR</Text>
                  <Text style={styles.menuItemText}>Clear conversation</Text>
                </Pressable>
                <Text style={[styles.mono, styles.chatSectionTitle]}>CHATS</Text>
                <ScrollView style={styles.chatList} contentContainerStyle={styles.chatListContent}>
                  {chats.filter((chat) => chat.messages.length > 0).map((chat) => (
                    <View key={chat.id} style={[
                      styles.chatItem,
                      chat.id === activeChatId && styles.chatItemActive,
                      mode === "thinking" && styles.menuItemDisabled,
                    ]}>
                      {editingChatId === chat.id ? (
                        <TextInput
                          value={editedChatTitle}
                          onChangeText={setEditedChatTitle}
                          onSubmitEditing={() => saveChatTitle(chat.id)}
                          autoFocus
                          selectTextOnFocus
                          returnKeyType="done"
                          accessibilityLabel="Edit chat title"
                          style={[styles.chatItemContent, styles.chatTitleInput]}
                        />
                      ) : (
                        <Pressable
                          onPress={() => openChat(chat.id)}
                          disabled={mode === "thinking"}
                          accessibilityRole="button"
                          accessibilityLabel={`Open chat ${chat.title}`}
                          accessibilityState={{ selected: chat.id === activeChatId, disabled: mode === "thinking" }}
                          style={styles.chatItemContent}
                        >
                          <Text numberOfLines={1} style={[styles.chatItemTitle, chat.id === activeChatId && styles.chatItemTitleActive]}>
                            {chat.title}
                          </Text>
                          <Text numberOfLines={1} style={styles.chatItemPreview}>
                            {chat.messages.length ? chat.messages[0].content || chat.messages[0].attachments?.[0]?.name : "No messages yet"}
                          </Text>
                          <Text numberOfLines={1} style={styles.chatItemTimestamp}>
                            {formatTimestamp(chat.updatedAt || chat.createdAt)}
                          </Text>
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => editingChatId === chat.id ? saveChatTitle(chat.id) : startEditingChat(chat)}
                        disabled={mode === "thinking"}
                        accessibilityRole="button"
                        accessibilityLabel={editingChatId === chat.id ? "Save chat title" : `Rename chat ${chat.title}`}
                        hitSlop={8}
                        style={styles.deleteChatButton}
                      >
                        <Svg
                          width={16}
                          height={16}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke={editingChatId === chat.id ? colors.primary : colors.mutedForeground}
                          strokeWidth={1.7}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          {editingChatId === chat.id
                            ? <Path d="m5 12 4 4L19 6" />
                            : <Path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" />}
                        </Svg>
                      </Pressable>
                      <Pressable
                        onPress={() => editingChatId === chat.id ? cancelEditingChat() : deleteChat(chat.id, chat.title)}
                        disabled={mode === "thinking"}
                        accessibilityRole="button"
                        accessibilityLabel={editingChatId === chat.id ? "Cancel editing chat title" : `Delete chat ${chat.title}`}
                        hitSlop={8}
                        style={styles.deleteChatButton}
                      >
                        {editingChatId === chat.id ? (
                          <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.mutedForeground} strokeWidth={1.7} strokeLinecap="round">
                            <Path d="m6 6 12 12M18 6 6 18" />
                          </Svg>
                        ) : <Svg
                          width={16}
                          height={16}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke={colors.mutedForeground}
                          strokeWidth={1.7}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <Path d="M3 6h18M8 6V4h8v2m-11 0 1 14h12l1-14M10 11v5m4-5v5" />
                        </Svg>}
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
                <View style={styles.menuFooter}>
                  <View style={styles.statusRow}>
                    <View style={styles.statusItem}>
                      <Pulse color={API ? colors.primary : colors.warn} />
                      <Text style={styles.statusText}>{API ? "CORE ONLINE" : "DEMO MODE"}</Text>
                    </View>
                    <Text style={styles.statusText}>VOICE {voiceOut ? "ON" : "OFF"}</Text>
                  </View>
                </View>
              </SafeAreaView>
            </View>
          </Modal>

          <Modal
            visible={settingsOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setSettingsOpen(false)}
          >
            <SafeAreaView style={styles.settingsPage}>
              <View style={styles.settingsHeader}>
                <Pressable
                  onPress={() => setSettingsOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Close settings"
                  style={styles.settingsBackButton}
                >
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.8}>
                    <Path d="m15 18-6-6 6-6" />
                  </Svg>
                </Pressable>
                <Text style={[styles.mono, styles.settingsHeaderTitle]}>SETTINGS</Text>
                <View style={styles.settingsBackButton} />
              </View>
              <ScrollView style={styles.settingsContent} contentContainerStyle={styles.settingsContentContainer}>
                <Text style={[styles.mono, styles.settingsSectionTitle]}>PREFERENCES</Text>
                <View style={styles.settingsRow}>
                  <View style={styles.settingsRowCopy}>
                    <Text style={styles.settingsLabel}>Voice replies</Text>
                    <Text style={styles.settingsDescription}>Speak replies aloud through the voice server</Text>
                  </View>
                  <Switch
                    value={voiceOut}
                    onValueChange={setVoiceOut}
                    accessibilityLabel="Voice replies"
                    trackColor={{ false: colors.border, true: "rgba(77,216,236,0.5)" }}
                    thumbColor={voiceOut ? colors.primary : colors.mutedForeground}
                  />
                </View>
                <View style={[styles.settingsRow, { marginTop: 8 }]}>
                  <View style={styles.settingsRowCopy}>
                    <Text style={styles.settingsLabel}>Speech input</Text>
                    <Text style={styles.settingsDescription}>Allow microphone dictation from the composer</Text>
                  </View>
                  <Switch
                    value={speechInput}
                    onValueChange={setSpeechInput}
                    accessibilityLabel="Speech input"
                    trackColor={{ false: colors.border, true: "rgba(77,216,236,0.5)" }}
                    thumbColor={speechInput ? colors.primary : colors.mutedForeground}
                  />
                </View>

                <Text style={[styles.mono, styles.settingsSectionTitle, { marginTop: 28 }]}>SYSTEM</Text>
                <View style={styles.aboutCard}>
                  <View style={styles.systemStatusRow}>
                    <Text style={styles.settingsLabel}>Assistant core</Text>
                    <View style={styles.statusItem}>
                      <Pulse color={API ? colors.primary : colors.warn} />
                      <Text style={[styles.statusText, { color: API ? colors.primary : colors.warn }]}>
                        {API ? "ONLINE" : "LOCAL DEMO"}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.settingsDescription, { marginTop: 10 }]}>
                    {API ? "Connected through the configured TTS and chat server." : "Using built-in demonstration responses."}
                  </Text>
                </View>

                <Text style={[styles.mono, styles.settingsSectionTitle, { marginTop: 28 }]}>DATA</Text>
                <Pressable
                  onPress={clearAllChats}
                  disabled={mode === "thinking"}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all conversations"
                  style={[styles.dangerRow, mode === "thinking" && styles.menuItemDisabled]}
                >
                  <View style={styles.settingsRowCopy}>
                    <Text style={styles.dangerLabel}>Clear all conversations</Text>
                    <Text style={styles.settingsDescription}>Remove every saved chat from this session</Text>
                  </View>
                  <Text style={styles.dangerAction}>CLEAR</Text>
                </Pressable>

                <Text style={[styles.mono, styles.settingsSectionTitle, { marginTop: 28 }]}>ABOUT</Text>
                <View style={styles.aboutCard}>
                  <Text style={styles.settingsLabel}>J.A.R.V.I.S</Text>
                  <Text style={styles.settingsDescription}>
                    Version 1.0.0 - {API ? "Online" : "Local demo"}
                  </Text>
                  <Text style={[styles.settingsDescription, { marginTop: 12 }]}>
                    {API
                      ? "Responses are provided by the configured server. Chats and attachments are kept on this device for the current session."
                      : "Responses are simulated. Chats and attachments are kept on this device for the current session."}
                  </Text>
                </View>
              </ScrollView>
            </SafeAreaView>
          </Modal>

          <View style={styles.coreDock}>
            <Core mode={mode} small={false} onTap={toggleListen} />
          </View>

          {/* Conversation */}
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1, marginTop: 8 }}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 16 }}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            keyboardShouldPersistTaps="handled"
          >
            {empty && (
              <View style={styles.homeContent}>
                <View style={styles.homeWelcome}>
                  <View pointerEvents="none" style={styles.homeWelcomeOrb} />
                  <View pointerEvents="none" style={styles.homeWelcomeOrbCore} />
                  <View style={styles.homeWelcomeHeader}>
                    <Text numberOfLines={1} style={[styles.homeEyebrow, styles.homeWelcomeGreeting]}>
                      {greeting.toUpperCase()}  /  J.A.R.V.I.S
                    </Text>
                    <View style={styles.homeWelcomeSignal}>
                      <Pulse color={colors.primary} />
                      <Text style={styles.homeWelcomeSignalText}>READY</Text>
                    </View>
                  </View>
                  <Text style={styles.homeTitle}>At your service, sir.</Text>
                  <Text style={styles.homeSubtitle}>Give me a mission. I'll handle the details.</Text>
                  <View style={styles.homeWelcomeFooter}>
                    <View style={styles.homeWelcomeRule} />
                    <Text style={styles.homeWelcomePrompt}>AWAITING YOUR NEXT MOVE</Text>
                  </View>
                </View>

                <View style={styles.homeStatus}>
                  <View style={styles.homeStatusItem}>
                    <Pulse color={API ? colors.primary : colors.warn} />
                    <Text style={styles.homeStatusLabel}>{API ? "AI LINK CONFIGURED" : "DEMO RESPONSES"}</Text>
                  </View>
                  <View style={styles.homeStatusDivider} />
                  <View style={styles.homeStatusItem}>
                    <Pulse color={voiceOut ? colors.primary : colors.mutedForeground} />
                    <Text style={styles.homeStatusLabel}>VOICE {voiceOut ? "ENABLED" : "MUTED"}</Text>
                  </View>
                </View>

                <View style={styles.homeActionsHeader}>
                  <Text style={styles.homeSectionTitle}>A few places to start</Text>
                </View>
                <View style={styles.homeActions}>
                  {HOME_ACTIONS.map((action) => (
                    <Pressable
                      key={action.code}
                      onPress={() => {
                        if (action.type === "attachment") {
                          setAttachmentMenuOpen(true);
                        } else {
                          void send(action.prompt);
                        }
                      }}
                      disabled={mode === "thinking"}
                      accessibilityRole="button"
                      accessibilityLabel={`${action.title}. ${action.detail}`}
                      style={({ pressed }) => [
                        styles.homeAction,
                        pressed && styles.homeActionPressed,
                        mode === "thinking" && styles.menuItemDisabled,
                      ]}
                    >
                      <View style={styles.homeActionTop}>
                        <Text style={styles.homeActionCode}>{action.code}</Text>
                        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={1.6}>
                          <Path d="M7 17 17 7M8 7h9v9" />
                        </Svg>
                      </View>
                      <Text style={styles.homeActionTitle}>{action.title}</Text>
                      <Text style={styles.homeActionDetail}>{action.detail}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.homeFootnote}>TAP THE CORE TO SPEAK  /  DRAG TO ORIENT</Text>
              </View>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <View key={i} style={{ alignItems: "flex-end", marginBottom: 20 }}>
                  <View style={styles.userBubble}>
                    {m.content ? <Text style={styles.userBubbleText}>{m.content}</Text> : null}
                    {m.attachments?.map((attachment) => (
                      <View key={attachment.id} style={styles.sentAttachment}>
                        {attachment.kind === "image" ? (
                          <Image source={{ uri: attachment.uri }} style={styles.sentAttachmentImage} />
                        ) : (
                          <View style={styles.sentFileBadge}>
                            <Text style={[styles.mono, { color: colors.primary, fontSize: 8 }]}>FILE</Text>
                          </View>
                        )}
                        <Text numberOfLines={1} style={styles.sentAttachmentName}>{attachment.name}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={styles.userMessageTimestamp}>{formatTimestamp(m.timestamp)}</Text>
                </View>
              ) : (
                <View key={i} style={styles.assistant}>
                  <Text style={[styles.mono, { color: colors.primary, fontSize: 9, letterSpacing: 3 }]}>JARVIS</Text>
                  {m.content ? (
                    <Text style={styles.assistantText}>{m.content}</Text>
                  ) : (
                    <Text style={[styles.mono, { marginTop: 4, textTransform: "none", letterSpacing: 0 }]}>Analyzing_</Text>
                  )}
                  <View style={styles.assistantFooter}>
                    <Text numberOfLines={1} style={styles.messageTimestamp}>{formatTimestamp(m.timestamp)}</Text>
                    {m.content && !(mode === "thinking" && i === messages.length - 1) && (
                      <View style={styles.messageActions}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={m.feedback === "like" ? "Remove positive feedback" : "Like response"}
                          accessibilityState={{ selected: m.feedback === "like" }}
                          onPress={() => toggleFeedback(m.timestamp, "like")}
                          style={[styles.messageActionButton, m.feedback === "like" && styles.messageActionSelected]}
                        >
                          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={m.feedback === "like" ? colors.primary : colors.mutedForeground} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                            <Path d="M7 10v11M7 10h10.5a2 2 0 0 1 2 2l-1.4 7a2.5 2.5 0 0 1-2.5 2H7M11 10l1-6a2 2 0 0 1 2 2v4" />
                            <Rect x={3} y={10} width={4} height={11} rx={1} />
                          </Svg>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={m.feedback === "dislike" ? "Remove negative feedback" : "Dislike response"}
                          accessibilityState={{ selected: m.feedback === "dislike" }}
                          onPress={() => toggleFeedback(m.timestamp, "dislike")}
                          style={[styles.messageActionButton, m.feedback === "dislike" && styles.messageActionDislikeSelected]}
                        >
                          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={m.feedback === "dislike" ? "#FF8A8A" : colors.mutedForeground} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                            <G transform="rotate(180 12 12)">
                              <Path d="M7 10v11M7 10h10.5a2 2 0 0 1 2 2l-1.4 7a2.5 2.5 0 0 1-2.5 2H7M11 10l1-6a2 2 0 0 1 2 2v4" />
                              <Rect x={3} y={10} width={4} height={11} rx={1} />
                            </G>
                          </Svg>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={copiedMessageKey === `${activeChatId}:${m.timestamp}` ? "Response copied" : "Copy response"}
                          onPress={() => void copyAssistantResponse(`${activeChatId}:${m.timestamp}`, m.content)}
                          style={[
                            styles.messageActionButton,
                            copiedMessageKey === `${activeChatId}:${m.timestamp}` && styles.messageActionSelected,
                          ]}
                        >
                          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={copiedMessageKey === `${activeChatId}:${m.timestamp}` ? colors.primary : colors.mutedForeground} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                            {copiedMessageKey === `${activeChatId}:${m.timestamp}` ? (
                              <Path d="m5 12 4 4L19 6" />
                            ) : (
                              <>
                                <Rect x={8} y={8} width={12} height={13} rx={2} />
                                <Path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h3" />
                              </>
                            )}
                          </Svg>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={playingMessageKey === `${activeChatId}:${m.timestamp}` ? "Stop voice playback" : "Replay response aloud"}
                          accessibilityState={{ disabled: mode === "thinking" }}
                          disabled={mode === "thinking"}
                          onPress={() => playAssistantResponse(`${activeChatId}:${m.timestamp}`, m.content)}
                          style={[
                            styles.messageActionButton,
                            playingMessageKey === `${activeChatId}:${m.timestamp}` && styles.messageActionSelected,
                            mode === "thinking" && styles.messageActionDisabled,
                          ]}
                        >
                          <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={playingMessageKey === `${activeChatId}:${m.timestamp}` ? colors.primary : colors.mutedForeground} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                            {playingMessageKey === `${activeChatId}:${m.timestamp}` ? (
                              <Rect x={8} y={8} width={8} height={8} rx={1} fill={colors.primary} stroke="none" />
                            ) : (
                              <>
                                <Path d="M4 10v4h3l5 4V6l-5 4H4z" />
                                <Path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11" />
                              </>
                            )}
                          </Svg>
                        </Pressable>
                      </View>
                    )}
                  </View>
                </View>
              )
            )}
          </ScrollView>

          {/* Input */}
          <View style={styles.inputWrap}>
            {attachmentMenuOpen && (
              <View style={[styles.card, styles.attachmentMenu]}>
                {([
                  ["camera", "Camera", "Take a new photo"],
                  ["photos", "Photo library", "Choose photos"],
                  ["files", "Files", "Browse documents"],
                ] as const).map(([action, title, detail]) => (
                  <Pressable
                    key={action}
                    onPress={() => addAttachment(action)}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    style={styles.attachmentAction}
                  >
                    <View style={styles.attachmentIcon}>
                      <AttachmentIcon type={action} />
                    </View>
                    <View>
                      <Text style={styles.attachmentTitle}>{title}</Text>
                      <Text style={styles.attachmentDetail}>{detail}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
            {attachments.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.attachmentList}
              >
                {attachments.map((attachment) => (
                  <View key={attachment.id} style={styles.attachmentChip}>
                    {attachment.kind === "image" ? (
                      <Image source={{ uri: attachment.uri }} style={styles.attachmentThumbnail} />
                    ) : (
                      <View style={styles.fileBadge}>
                        <Text style={[styles.mono, { color: colors.primary, fontSize: 8 }]}>FILE</Text>
                      </View>
                    )}
                    <Text numberOfLines={1} style={styles.attachmentName}>{attachment.name}</Text>
                    <Pressable
                      onPress={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${attachment.name}`}
                      hitSlop={8}
                      style={styles.removeAttachment}
                    >
                      <Text style={styles.removeAttachmentText}>×</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
            <View style={[styles.card, styles.inputBar]}>
              <Pressable
                onPress={() => setAttachmentMenuOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityLabel={attachmentMenuOpen ? "Close attachments" : "Add attachment"}
                style={[styles.circleBtn, styles.addButton, attachmentMenuOpen && styles.addButtonActive]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.primary} strokeWidth={2}>
                  <Path d={attachmentMenuOpen ? "M6 6l12 12M18 6L6 18" : "M12 5v14M5 12h14"} />
                </Svg>
              </Pressable>
              <TextInput
                ref={inputRef}
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => send(input)}
                placeholder={mode === "listening" ? "Listening…" : "Ask Jarvis anything"}
                placeholderTextColor={colors.mutedForeground}
                selectionColor={colors.primary}
                keyboardAppearance="dark"
                returnKeyType="send"
                accessibilityLabel="Message Jarvis"
                style={styles.input}
              />
              {((input.trim() || attachments.length > 0) && mode !== "listening") ? (
                <Pressable
                  onPress={() => send(input)}
                  disabled={mode === "thinking"}
                  accessibilityLabel="Send"
                  style={[styles.circleBtn, { backgroundColor: colors.primary, opacity: mode === "thinking" ? 0.4 : 1 }]}
                >
                  {mode === "thinking" ? (
                    <ActivityIndicator color={colors.primaryForeground} />
                  ) : (
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.primaryForeground} strokeWidth={2}>
                      <Path d="M5 12h14M13 6l6 6-6 6" />
                    </Svg>
                  )}
                </Pressable>
              ) : (
                <Pressable
                  onPress={toggleListen}
                  disabled={mode === "thinking"}
                  accessibilityRole="button"
                  accessibilityLabel={mode === "listening" ? "Stop listening" : "Speak to Jarvis"}
                  accessibilityState={{ selected: mode === "listening", disabled: mode === "thinking" }}
                  style={[
                    styles.circleBtn,
                    {
                      borderWidth: 1,
                      borderColor: mode === "listening" ? colors.warn : "rgba(77,216,236,0.6)",
                      backgroundColor: mode === "listening" ? "rgba(240,169,58,0.15)" : "transparent",
                      opacity: mode === "thinking" ? 0.4 : 1,
                    },
                  ]}
                >
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none"
                       stroke={mode === "listening" ? colors.warn : colors.primary} strokeWidth={1.8}>
                    {mode === "listening" ? (
                      <Rect x="7" y="7" width="10" height="10" rx="1" fill={colors.warn} />
                    ) : (
                      <>
                        <Rect x="9" y="3" width="6" height="12" rx="3" />
                        <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                      </>
                    )}
                  </Svg>
                </Pressable>
              )}
            </View>
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </View>
  );
}

export default function App() {
  const [loaded, fontError] = useFonts({ ChakraPetch_600SemiBold, IBMPlexSans_400Regular, IBMPlexMono_400Regular });
  const [appReady, setAppReady] = useState(false);
  const [bootScreenVisible, setBootScreenVisible] = useState(false);
  const handleBootDone = useCallback(() => setBootScreenVisible(false), []);

  useEffect(() => {
    if (!loaded && !fontError) return;
    if (fontError) console.error("Could not load app fonts:", fontError);
    let active = true;
    SplashScreen.hideAsync().then(
      () => {
        if (active) {
          setAppReady(true);
          setBootScreenVisible(true);
        }
      },
      (error: unknown) => console.error("Could not hide the native splash screen:", error)
    );
    return () => {
      active = false;
    };
  }, [fontError, loaded]);

  if ((!loaded && !fontError) || !appReady) return <View style={styles.root} />;
  return (
    <SafeAreaProvider>
      <Jarvis />
      {bootScreenVisible && <LoadingScreen onDone={handleBootDone} />}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingTop: 12,
  },
  headerStart: { flexDirection: "row", alignItems: "center", gap: 12 },
  menuButton: {
    width: 38, height: 38, alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: colors.border, borderRadius: 19,
  },
  mono: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 2.5, color: colors.mutedForeground },
  title: { fontFamily: fonts.display, fontSize: 34, letterSpacing: 12, color: colors.foreground },
  menuOverlay: { flex: 1, flexDirection: "row", backgroundColor: "rgba(0,0,0,0.42)" },
  menuDrawer: {
    width: 300, maxWidth: "82%", backgroundColor: "rgba(10,14,19,0.98)",
    borderRightWidth: 1, borderRightColor: colors.border, paddingHorizontal: 20,
  },
  menuHeading: { paddingTop: 28, paddingBottom: 22, borderBottomWidth: 1, borderBottomColor: colors.border },
  menuTitle: { fontSize: 22, letterSpacing: 5 },
  menuSubtitle: { marginTop: 8, letterSpacing: 1.5 },
  menuItem: {
    minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10,
    paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 8,
  },
  menuItemDisabled: { opacity: 0.45 },
  menuItemIcon: { width: 24, textAlign: "center", color: colors.primary, fontFamily: fonts.mono, fontSize: 9, letterSpacing: 0.5 },
  menuItemText: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  chatSectionTitle: { marginTop: 24, marginBottom: 10, fontSize: 9, letterSpacing: 2 },
  chatList: { flex: 1, marginHorizontal: -8 },
  chatListContent: { paddingHorizontal: 8, paddingBottom: 12, gap: 6 },
  chatItem: { flexDirection: "row", alignItems: "center", paddingLeft: 12, paddingRight: 8, paddingVertical: 4, borderRadius: 7, borderWidth: 1, borderColor: "transparent" },
  chatItemActive: { backgroundColor: "rgba(77,216,236,0.08)", borderColor: "rgba(77,216,236,0.35)" },
  chatItemContent: { flex: 1, paddingVertical: 7 },
  chatTitleInput: {
    minHeight: 40,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.foreground,
  },
  deleteChatButton: { width: 30, height: 34, alignItems: "center", justifyContent: "center" },
  chatItemTitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.foreground },
  chatItemTitleActive: { color: colors.primary },
  chatItemPreview: { marginTop: 4, fontFamily: fonts.sans, fontSize: 11, color: colors.mutedForeground },
  chatItemTimestamp: { marginTop: 4, fontFamily: fonts.mono, fontSize: 9, color: colors.mutedForeground },
  menuFooter: { marginTop: "auto", paddingVertical: 18, borderTopWidth: 1, borderTopColor: colors.border },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  statusItem: { flexDirection: "row", alignItems: "center", gap: 7 },
  statusText: { fontFamily: fonts.mono, fontSize: 8, letterSpacing: 1.2, color: colors.mutedForeground },
  homeContent: { paddingHorizontal: 4, paddingTop: 24, paddingBottom: 24 },
  homeWelcome: {
    position: "relative", overflow: "hidden", paddingHorizontal: 14, paddingVertical: 15,
    backgroundColor: "rgba(10,18,24,0.9)", borderWidth: 1, borderLeftWidth: 2,
    borderColor: colors.border, borderLeftColor: colors.primary, borderRadius: 9,
  },
  homeWelcomeOrb: {
    position: "absolute", right: -42, top: -50, width: 138, height: 138, borderRadius: 69,
    borderWidth: 1, borderColor: "rgba(77,216,236,0.12)",
  },
  homeWelcomeOrbCore: {
    position: "absolute", right: -8, top: 24, width: 68, height: 68, borderRadius: 34,
    borderWidth: 1, borderColor: "rgba(77,216,236,0.08)",
  },
  homeWelcomeHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  homeWelcomeGreeting: { flex: 1 },
  homeWelcomeSignal: { flexDirection: "row", alignItems: "center", gap: 5 },
  homeWelcomeSignalText: { fontFamily: fonts.mono, fontSize: 7, letterSpacing: 1, color: colors.primary },
  homeEyebrow: { fontFamily: fonts.mono, fontSize: 8, letterSpacing: 1.6, color: colors.primary },
  homeTitle: { marginTop: 10, fontFamily: fonts.display, fontSize: 24, letterSpacing: 0.4, color: colors.foreground },
  homeSubtitle: { marginTop: 5, fontFamily: fonts.sans, fontSize: 12, lineHeight: 17, color: colors.mutedForeground },
  homeWelcomeFooter: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 15 },
  homeWelcomeRule: { width: 24, height: 1, backgroundColor: colors.primary },
  homeWelcomePrompt: { fontFamily: fonts.mono, fontSize: 7, letterSpacing: 1.4, color: colors.mutedForeground },
  homeStatus: {
    minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-evenly", gap: 8,
    marginTop: 20, paddingHorizontal: 10, backgroundColor: "rgba(10,18,24,0.76)",
    borderWidth: 1, borderColor: colors.border, borderRadius: 7,
  },
  homeStatusItem: { flexDirection: "row", alignItems: "center", gap: 7 },
  homeStatusLabel: { fontFamily: fonts.mono, fontSize: 7, letterSpacing: 0.9, color: colors.mutedForeground },
  homeStatusDivider: { width: 1, height: 15, backgroundColor: colors.border },
  homeActionsHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 25 },
  homeSectionTitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  homeActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10, marginTop: 11 },
  homeAction: {
    width: "48%", minHeight: 112, padding: 12, backgroundColor: "rgba(12,21,28,0.86)",
    borderWidth: 1, borderColor: colors.border, borderRadius: 8,
  },
  homeActionPressed: { backgroundColor: "rgba(77,216,236,0.12)", borderColor: "rgba(77,216,236,0.6)" },
  homeActionTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  homeActionCode: { fontFamily: fonts.mono, fontSize: 7, letterSpacing: 1, color: colors.primary },
  homeActionTitle: { marginTop: 14, fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  homeActionDetail: { marginTop: 4, fontFamily: fonts.sans, fontSize: 10, lineHeight: 14, color: colors.mutedForeground },
  homeFootnote: { marginTop: 17, fontFamily: fonts.mono, fontSize: 7, letterSpacing: 1.6, color: colors.mutedForeground, textAlign: "center" },
  coreDock: { alignItems: "center", paddingTop: 8 },
  settingsPage: { flex: 1, backgroundColor: colors.background },
  settingsHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  settingsBackButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  settingsHeaderTitle: { color: colors.foreground, fontSize: 11 },
  settingsContent: { flex: 1 },
  settingsContentContainer: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 36 },
  settingsSectionTitle: { marginBottom: 10, fontSize: 9, letterSpacing: 2 },
  settingsRow: {
    minHeight: 72, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 12,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 8,
  },
  settingsRowCopy: { flex: 1, paddingVertical: 12 },
  settingsLabel: { fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  settingsDescription: { marginTop: 4, fontFamily: fonts.sans, fontSize: 11, lineHeight: 16, color: colors.mutedForeground },
  aboutCard: { padding: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 8 },
  systemStatusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  dangerRow: {
    minHeight: 72, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, gap: 12,
    backgroundColor: "rgba(255,107,107,0.05)", borderWidth: 1, borderColor: "rgba(255,107,107,0.28)", borderRadius: 8,
  },
  dangerLabel: { fontFamily: fonts.sans, fontSize: 14, color: "#FF8A8A" },
  dangerAction: { fontFamily: fonts.mono, fontSize: 9, letterSpacing: 1.2, color: "#FF8A8A" },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  userBubble: {
    backgroundColor: colors.secondary, paddingHorizontal: 12, paddingVertical: 10, maxWidth: "85%", gap: 8,
    borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 8, borderBottomRightRadius: 0, overflow: "hidden",
  },
  userBubbleText: { fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  sentAttachment: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 240 },
  sentAttachmentImage: { width: 52, height: 52, borderRadius: 5, backgroundColor: colors.card },
  sentFileBadge: { width: 36, height: 36, borderRadius: 5, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" },
  sentAttachmentName: { flexShrink: 1, fontFamily: fonts.sans, fontSize: 11, color: colors.foreground },
  assistant: { borderLeftWidth: 1, borderLeftColor: "rgba(77,216,236,0.5)", paddingLeft: 14, marginBottom: 20 },
  assistantText: { fontFamily: fonts.sans, fontSize: 14.5, lineHeight: 22, color: "rgba(230,238,242,0.9)", marginTop: 4 },
  assistantFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 6, minHeight: 28 },
  messageActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  messageActionButton: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: 6 },
  messageActionSelected: { backgroundColor: "rgba(77,216,236,0.1)" },
  messageActionDislikeSelected: { backgroundColor: "rgba(255,138,138,0.1)" },
  messageActionDisabled: { opacity: 0.35 },
  messageTimestamp: { flexShrink: 1, fontFamily: fonts.mono, fontSize: 8, letterSpacing: 0.4, color: colors.mutedForeground },
  userMessageTimestamp: { marginTop: 5, fontFamily: fonts.mono, fontSize: 9, letterSpacing: 0.5, color: colors.mutedForeground },
  inputWrap: { paddingHorizontal: 16, paddingBottom: 12, paddingTop: 8 },
  inputBar: { flexDirection: "row", alignItems: "center", borderRadius: 999, padding: 6, gap: 8 },
  input: {
    flex: 1,
    fontSize: 16,
    color: "#FFFFFF",
    paddingVertical: 8,
    minHeight: 44,
    textAlignVertical: "center",
  },
  circleBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  addButton: { borderWidth: 1, borderColor: colors.border, backgroundColor: "transparent" },
  addButtonActive: { backgroundColor: "rgba(77,216,236,0.12)", borderColor: "rgba(77,216,236,0.6)" },
  attachmentMenu: { borderRadius: 12, padding: 6, marginBottom: 10 },
  attachmentAction: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 8, gap: 12 },
  attachmentIcon: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border,
    alignItems: "center", justifyContent: "center",
  },
  attachmentTitle: { fontFamily: fonts.sans, fontSize: 14, color: colors.foreground },
  attachmentDetail: { fontFamily: fonts.sans, fontSize: 11, color: colors.mutedForeground, marginTop: 2 },
  attachmentList: { gap: 8, paddingBottom: 10 },
  attachmentChip: {
    flexDirection: "row", alignItems: "center", maxWidth: 220, gap: 7, padding: 6,
    borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  attachmentThumbnail: { width: 32, height: 32, borderRadius: 5, backgroundColor: colors.secondary },
  fileBadge: { width: 32, height: 32, borderRadius: 5, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center" },
  attachmentName: { flexShrink: 1, maxWidth: 135, fontFamily: fonts.sans, fontSize: 11, color: colors.foreground },
  removeAttachment: { width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  removeAttachmentText: { fontFamily: fonts.sans, fontSize: 20, lineHeight: 22, color: colors.mutedForeground },
});

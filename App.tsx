import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, View,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { ChakraPetch_600SemiBold } from "@expo-google-fonts/chakra-petch";
import { IBMPlexSans_400Regular } from "@expo-google-fonts/ibm-plex-sans";
import { IBMPlexMono_400Regular } from "@expo-google-fonts/ibm-plex-mono";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";

import { Background } from "./src/Background";
import { Core, Mode } from "./src/Core";
import { colors, fonts } from "./src/theme";

type Msg = { role: "user" | "assistant"; content: string; attachments?: Attachment[] };
type Attachment = { id: string; uri: string; name: string; kind: "image" | "file" };
type AttachmentAction = "camera" | "photos" | "files";

const STATUS: Record<Mode, string> = {
  idle: "Standing by",
  listening: "Listening",
  thinking: "Processing",
  speaking: "Responding",
};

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
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [attachmentMenuOpen, setAttachmentMenuOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("idle");
  const [voiceOut, setVoiceOut] = useState(true);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const finalText = useRef("");
  const modeRef = useRef<Mode>("idle");
  modeRef.current = mode;
  const voiceRef = useRef<string | undefined>(undefined);
  const clock = useClock();

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const send = useCallback(async (text: string, sentAttachments: Attachment[] = attachments) => {
    const q = text.trim();
    if ((!q && sentAttachments.length === 0) || modeRef.current === "thinking") return;
    const next: Msg[] = [...messages, { role: "user", content: q, attachments: sentAttachments }];
    setMessages([...next, { role: "assistant", content: "" }]);
    setInput("");
    setAttachments([]);
    setAttachmentMenuOpen(false);
    setMode("thinking");
    await sleep(900);
    const reply = nextReply();
    let full = "";
    for (const word of reply.split(" ")) {
      full += (full ? " " : "") + word;
      setMessages([...next, { role: "assistant", content: full }]);
      await sleep(45);
    }
    if (voiceOut) {
      setMode("speaking"); // visual only
      await sleep(Math.min(4000, reply.length * 25));
    }
    setMode("idle");
  }, [attachments, messages, voiceOut]);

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

  // Simulated listening: no microphone, just the UI state.
  function toggleListen() {
    if (mode === "listening") {
      timers.current.forEach(clearTimeout);
      setMode("idle");
      return;
    }
    setMode("listening");
    const phrase = "What's on my schedule today";
    phrase.split(" ").forEach((_, i) => {
      timers.current.push(setTimeout(() => setInput(phrase.split(" ").slice(0, i + 1).join(" ")), 500 + i * 300));
    });
    timers.current.push(setTimeout(() => { setMode("idle"); void send(phrase); }, 500 + phrase.split(" ").length * 300 + 500));
  }

  const empty = messages.length === 0;
  const hh = clock ? clock.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--";
  const ss = clock ? String(clock.getSeconds()).padStart(2, "0") : "--";

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <Background />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {/* Status bar */}
          <View style={styles.header}>
            <View style={styles.row}>
              <Pulse color={mode === "idle" ? colors.primary : colors.warn} />
              <Text style={styles.mono}>{STATUS[mode].toUpperCase()}</Text>
            </View>
            <Text style={[styles.mono, { color: colors.foreground }]}>
              {hh}<Text style={{ color: colors.mutedForeground }}>:{ss}</Text>
            </Text>
            <Pressable
              onPress={() => setVoiceOut((v) => !v)}
              accessibilityLabel={voiceOut ? "Mute voice replies" : "Unmute voice replies"}
              style={[styles.voiceBtn, { borderColor: voiceOut ? "rgba(77,216,236,0.5)" : colors.border }]}
            >
              <Text style={[styles.mono, { color: voiceOut ? colors.primary : colors.mutedForeground }]}>
                VOICE {voiceOut ? "ON" : "OFF"}
              </Text>
            </Pressable>
          </View>

          {/* Core */}
          <View style={{ alignItems: "center", paddingTop: empty ? 56 : 16 }}>
            <Core mode={mode} small={!empty} />
            {empty && (
              <View style={{ marginTop: 32, alignItems: "center" }}>
                <Text style={styles.title}>J.A.R.V.I.S</Text>
                <Text style={[styles.mono, { marginTop: 8, letterSpacing: 3 }]}>
                  JUST A RATHER VERY INTELLIGENT SYSTEM
                </Text>
              </View>
            )}
          </View>

          {/* Conversation */}
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1, marginTop: 16 }}
            contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            keyboardShouldPersistTaps="handled"
          >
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
                </View>
              ) : (
                <View key={i} style={styles.assistant}>
                  <Text style={[styles.mono, { color: colors.primary, fontSize: 9, letterSpacing: 3 }]}>JARVIS</Text>
                  {m.content ? (
                    <Text style={styles.assistantText}>{m.content}</Text>
                  ) : (
                    <Text style={[styles.mono, { marginTop: 4, textTransform: "none", letterSpacing: 0 }]}>Analyzing_</Text>
                  )}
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
                value={input}
                onChangeText={setInput}
                onSubmitEditing={() => send(input)}
                placeholder={mode === "listening" ? "Listening…" : "Ask Jarvis anything"}
                placeholderTextColor={colors.mutedForeground}
                returnKeyType="send"
                accessibilityLabel="Message Jarvis"
                style={styles.input}
              />
              {input.trim() || attachments.length > 0 ? (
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
                  accessibilityLabel={mode === "listening" ? "Stop listening" : "Speak to Jarvis"}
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
                    <Rect x="9" y="3" width="6" height="12" rx="3" />
                    <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </Svg>
                </Pressable>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({ ChakraPetch_600SemiBold, IBMPlexSans_400Regular, IBMPlexMono_400Regular });
  if (!loaded) return <View style={styles.root} />;
  return (
    <SafeAreaProvider>
      <Jarvis />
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
  mono: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 2.5, color: colors.mutedForeground },
  voiceBtn: { borderWidth: 1, borderRadius: 2, paddingHorizontal: 8, paddingVertical: 4 },
  title: { fontFamily: fonts.display, fontSize: 34, letterSpacing: 12, color: colors.foreground },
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
  inputWrap: { paddingHorizontal: 16, paddingBottom: 12, paddingTop: 8 },
  inputBar: { flexDirection: "row", alignItems: "center", borderRadius: 999, padding: 6, gap: 8 },
  input: { flex: 1, fontFamily: fonts.sans, fontSize: 15, color: colors.foreground, paddingVertical: 8 },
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

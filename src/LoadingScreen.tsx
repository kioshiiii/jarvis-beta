// src/LoadingScreen.tsx
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, StatusBar, StyleSheet, Text, View } from "react-native";
import { useAudioPlayer } from "expo-audio";
import { Background } from "./Background";
import { Core } from "./Core";
import { colors, fonts } from "./theme";

const BOOT_LINES = [
  "INITIALIZING CORE SYSTEMS",
  "LOADING NEURAL INTERFACE",
  "CALIBRATING VOICE MODULE",
  "ESTABLISHING SECURE LINK",
  "ALL SYSTEMS NOMINAL",
];

export function LoadingScreen({ onDone, minDuration = 3000 }: { onDone: () => void; minDuration?: number }) {
  const audioPlayer = useAudioPlayer(require("../assets/loading.mp3"));
  const progress = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [pct, setPct] = useState(0);
  const [lineCount, setLineCount] = useState(1);

  useEffect(() => {
    audioPlayer.play();
    return () => audioPlayer.pause();
  }, [audioPlayer]);

  useEffect(() => {
    const sub = progress.addListener(({ value }) => setPct(Math.round(value * 100)));
    const fadeOut = Animated.timing(fade, { toValue: 0, duration: 450, useNativeDriver: true });
    const boot = Animated.timing(progress, {
      toValue: 1,
      duration: minDuration,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: false, // animating width
    });
    boot.start(({ finished }) => {
      if (finished) fadeOut.start(({ finished: faded }) => {
        if (faded) onDone();
      });
    });

    const step = minDuration / BOOT_LINES.length;
    const id = setInterval(() => setLineCount((n) => Math.min(n + 1, BOOT_LINES.length)), step);

    return () => {
      progress.removeListener(sub);
      clearInterval(id);
      boot.stop();
      fadeOut.stop();
    };
  }, [fade, minDuration, onDone, progress]);

  const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
      <StatusBar barStyle="light-content" />
      <Background />

      <View style={styles.center}>
        <Core mode="thinking" small={false} />

        <View style={styles.titleWrap}>
          <Text style={styles.title}>J.A.R.V.I.S</Text>
          <Text style={styles.subtitle}>JUST A RATHER VERY INTELLIGENT SYSTEM</Text>
        </View>
      </View>

      <View style={styles.bottom}>
        <View style={styles.log}>
          {BOOT_LINES.slice(0, lineCount).map((line, i) => {
            const isLast = i === lineCount - 1 && lineCount < BOOT_LINES.length;
            return (
              <Text key={line} style={[styles.logLine, isLast && { color: colors.primary }]}>
                {`> ${line}${isLast ? "_" : ""}`}
              </Text>
            );
          })}
        </View>

        <View style={styles.barHeader}>
          <Text style={styles.mono}>SYSTEM BOOT</Text>
          <Text style={[styles.mono, { color: colors.primary }]}>{pct}%</Text>
        </View>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { width: barWidth }]} />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: colors.background, zIndex: 100 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 40 },
  titleWrap: { marginTop: 32, alignItems: "center" },
  title: { fontFamily: fonts.display, fontSize: 34, letterSpacing: 12, color: colors.foreground },
  subtitle: { marginTop: 8, fontFamily: fonts.mono, fontSize: 10, letterSpacing: 3, color: colors.mutedForeground, textAlign: "center" },
  bottom: { paddingHorizontal: 28, paddingBottom: 56 },
  log: { minHeight: 96, justifyContent: "flex-end", marginBottom: 20, gap: 4 },
  logLine: { fontFamily: fonts.mono, fontSize: 10, letterSpacing: 1.5, color: colors.mutedForeground },
  barHeader: { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  mono: { fontFamily: fonts.mono, fontSize: 9, letterSpacing: 2.5, color: colors.mutedForeground },
  track: { height: 2, backgroundColor: colors.border, overflow: "hidden" },
  fill: { height: 2, backgroundColor: colors.primary },
});
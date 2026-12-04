import React, { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { colors } from "./theme";

export type Mode = "idle" | "listening" | "thinking" | "speaking";

function Spin({ duration, reverse, size, children }: { duration: number; reverse?: boolean; size: number; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [duration, v]);
  const rotate = v.interpolate({ inputRange: [0, 1], outputRange: reverse ? ["360deg", "0deg"] : ["0deg", "360deg"] });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { width: size, height: size, transform: [{ rotate }] }]}>
      {children}
    </Animated.View>
  );
}

export function Core({ mode, small }: { mode: Mode; small: boolean }) {
  const size = small ? 96 : 224;
  const active = mode !== "idle";
  const c = mode === "listening" ? colors.warn : colors.primary;

  // Animate the box size smoothly by scaling a fixed 224 canvas.
  const scale = useRef(new Animated.Value(small ? 96 / 224 : 1)).current;
  useEffect(() => {
    Animated.timing(scale, { toValue: small ? 96 / 224 : 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [small, scale]);

  // Breathing glow
  const breathe = useRef(new Animated.Value(0)).current;
  const breatheMs = mode === "speaking" ? 500 : mode === "thinking" ? 900 : 4000;
  useEffect(() => {
    breathe.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: breatheMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: breatheMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breatheMs, breathe]);
  const glowScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.05] });
  const glowOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });

  const S = 224;
  const k = S / 200; // svg viewBox is 200

  return (
    // Outer box reserves layout space for the current size.
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ width: S, height: S, transform: [{ scale }] }}>
        <Spin duration={40000} size={S}>
          <Svg width={S} height={S} viewBox="0 0 200 200">
            <Circle cx="100" cy="100" r="96" fill="none" stroke={c} strokeOpacity={0.25} strokeWidth={1} strokeDasharray="2 6" />
          </Svg>
        </Spin>
        <Spin duration={active ? 2500 : 14000} size={S}>
          <Svg width={S} height={S} viewBox="0 0 200 200">
            <Circle cx="100" cy="100" r="82" fill="none" stroke={c} strokeOpacity={0.7} strokeWidth={2} strokeDasharray="60 20 10 20" />
          </Svg>
        </Spin>
        <Spin duration={22000} reverse size={S}>
          <Svg width={S} height={S} viewBox="0 0 200 200">
            <Circle cx="100" cy="100" r="66" fill="none" stroke={c} strokeOpacity={0.45} strokeWidth={6} strokeDasharray="4 8" />
          </Svg>
        </Spin>
        <Svg width={S} height={S} viewBox="0 0 200 200" style={StyleSheet.absoluteFill}>
          {Array.from({ length: 12 }).map((_, i) => (
            <Rect key={i} x="98" y="44" width="4" height="10" fill={c} opacity={0.6} transform={`rotate(${i * 30} 100 100)`} />
          ))}
        </Svg>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center", opacity: glowOpacity, transform: [{ scale: glowScale }] },
          ]}
        >
          <Svg width={S * 0.62} height={S * 0.62} viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id="core" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#d9fbff" stopOpacity="1" />
                <Stop offset="0.35" stopColor={c} stopOpacity="1" />
                <Stop offset="0.72" stopColor={c} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="50" cy="50" r="50" fill="url(#core)" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

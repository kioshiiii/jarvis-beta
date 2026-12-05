// src/Core.tsx
import React, { useEffect, useId, useRef } from "react";
import { Animated, Easing, PanResponder, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { colors, fonts } from "./theme";

export type Mode = "idle" | "listening" | "thinking" | "speaking";

const SIZE = 224;

function Spin({
  duration,
  reverse = false,
  size,
  children,
}: {
  duration: number;
  reverse?: boolean;
  size: number;
  children: React.ReactNode;
}) {
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    rotation.setValue(0);
    const loop = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [duration, rotation]);

  const angle = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: reverse ? ["360deg", "0deg"] : ["0deg", "360deg"],
  });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { width: size, height: size, transform: [{ rotate: angle }] }]}
    >
      {children}
    </Animated.View>
  );
}

const range = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let a = from; a <= to; a += step) out.push(a);
  return out;
};

export function Core({
  mode,
  small,
  onTap,
}: {
  mode: Mode;
  small: boolean;
  onTap?: () => void;
}) {
  const haloId = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-halo`;
  const size = small ? 96 : SIZE;
  const active = mode !== "idle";
  const c = mode === "listening" ? colors.warn : colors.primary;
  const box = { width: SIZE, height: SIZE, viewBox: "0 0 200 200" } as const;

  const scale = useRef(new Animated.Value(small ? 96 / SIZE : 1)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const dragRotation = useRef(new Animated.Value(0)).current;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => Boolean(tapRef.current),
      onMoveShouldSetPanResponder: (_, gesture) =>
        Boolean(tapRef.current) && (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4),
      onPanResponderGrant: () => dragRotation.setValue(0),
      onPanResponderMove: (_, gesture) => {
        dragRotation.setValue(Math.max(-28, Math.min(28, gesture.dx * 0.25)));
      },
      onPanResponderRelease: (_, gesture) => {
        if (Math.abs(gesture.dx) < 8 && Math.abs(gesture.dy) < 8) tapRef.current?.();
        Animated.spring(dragRotation, {
          toValue: 0,
          useNativeDriver: true,
          stiffness: 150,
          damping: 16,
          mass: 0.7,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(dragRotation, {
          toValue: 0,
          useNativeDriver: true,
          stiffness: 150,
          damping: 16,
          mass: 0.7,
        }).start();
      },
      onPanResponderTerminationRequest: () => false,
    })
  ).current;

  // Smooth resize by scaling a fixed canvas
  useEffect(() => {
    Animated.timing(scale, {
      toValue: small ? 96 / SIZE : 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [scale, small]);

  // Breathing glow
  const breatheMs = mode === "speaking" ? 500 : mode === "thinking" ? 900 : 4000;
  useEffect(() => {
    breathe.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: breatheMs / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: breatheMs / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe, breatheMs]);

  const glowScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.05] });
  const glowOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  const dragAngle = dragRotation.interpolate({
    inputRange: [-28, 28],
    outputRange: ["-28deg", "28deg"],
  });

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View
        style={{ width: SIZE, height: SIZE, transform: [{ scale }, { rotate: dragAngle }] }}
        accessible={Boolean(onTap)}
        accessibilityRole={onTap ? "button" : undefined}
        accessibilityLabel={onTap ? "JARVIS core. Tap to toggle voice input or drag to rotate." : undefined}
        {...responder.panHandlers}
      >
        {/* soft glow behind everything */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: glowOpacity, transform: [{ scale: glowScale }] }]}>
          <Svg {...box}>
            <Defs>
              <RadialGradient id={haloId} cx="100" cy="100" r="98" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={c} stopOpacity="0.28" />
                <Stop offset="0.6" stopColor={c} stopOpacity="0.08" />
                <Stop offset="1" stopColor={c} stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="100" cy="100" r="98" fill={`url(#${haloId})`} />
          </Svg>
        </Animated.View>

        {/* outer ring with bright arc segments */}
        <Spin duration={active ? 18000 : 30000} size={SIZE}>
          <Svg {...box}>
            <Circle cx="100" cy="100" r="96" fill="none" stroke={c} strokeOpacity={0.35} strokeWidth={1} />
            <Circle cx="100" cy="100" r="96" fill="none" stroke={c} strokeOpacity={0.95} strokeWidth={3} strokeDasharray="140 463" />
            <Circle cx="100" cy="100" r="96" fill="none" stroke={c} strokeOpacity={0.95} strokeWidth={3} strokeDasharray="22 581" strokeDashoffset={-260} />
            <Circle cx="100" cy="100" r="90" fill="none" stroke={c} strokeOpacity={0.5} strokeWidth={1} strokeDasharray="1 4" />
          </Svg>
        </Spin>

        {/* second ring, counter-rotating */}
        <Spin duration={active ? 24000 : 40000} reverse size={SIZE}>
          <Svg {...box}>
            <Circle cx="100" cy="100" r="85" fill="none" stroke={c} strokeOpacity={0.3} strokeWidth={1} />
            <Circle cx="100" cy="100" r="85" fill="none" stroke={c} strokeOpacity={0.85} strokeWidth={2} strokeDasharray="70 464" />
            <Circle cx="100" cy="100" r="85" fill="none" stroke={c} strokeOpacity={0.6} strokeWidth={2} strokeDasharray="18 516" strokeDashoffset={-300} />
          </Svg>
        </Spin>

        {/* gauges: solid bars (left), boxes (right + bottom), dotted arc */}
        <Spin duration={active ? 45000 : 80000} reverse size={SIZE}>
          <Svg {...box}>
            {range(150, 215, 5).map((a, i) => (
              <Rect
                key={`b${a}`}
                x="170"
                y="98.9"
                width="6.5"
                height="2.2"
                fill={c}
                opacity={0.3 + (0.7 * i) / 13}
                transform={`rotate(${a} 100 100)`}
              />
            ))}
            {range(-75, 15, 6.5).map((a, i) => (
              <Rect
                key={`r${a}`}
                x="162"
                y="98"
                width="5"
                height="4"
                rx={0.8}
                stroke={c}
                strokeWidth={0.8}
                fill={c}
                fillOpacity={i < 7 ? 0.3 : 0}
                opacity={0.85}
                transform={`rotate(${a} 100 100)`}
              />
            ))}
            {range(70, 125, 6).map((a) => (
              <Rect
                key={`s${a}`}
                x="154"
                y="98.4"
                width="4"
                height="3.2"
                rx={0.6}
                fill="none"
                stroke={c}
                strokeWidth={0.8}
                opacity={0.75}
                transform={`rotate(${a} 100 100)`}
              />
            ))}
            {range(190, 250, 4).map((a) => (
              <Circle key={`d${a}`} cx="147" cy="100" r="0.7" fill={c} opacity={0.6} transform={`rotate(${a} 100 100)`} />
            ))}
          </Svg>
        </Spin>

        {/* top bracket + inner ring ticks + label (static) */}
        <Svg {...box} style={StyleSheet.absoluteFill}>
          <Path d="M72 38 L84 31 H116 L128 38" fill="none" stroke={c} strokeOpacity={0.6} strokeWidth={1} />
          <Path d="M96 31 V27 M104 31 V27" stroke={c} strokeOpacity={0.8} strokeWidth={1} />
          <Circle cx="100" cy="100" r="39" fill="none" stroke={c} strokeOpacity={0.5} strokeWidth={1} strokeDasharray="1 3" />
          <Path d="M100 47v4M100 149v4M47 100h4M149 100h4" stroke={c} strokeOpacity={0.8} strokeWidth={1.2} />
          <SvgText
            x="100"
            y="103.2"
            fontSize="8.5"
            letterSpacing="1.4"
            fill="#cdeff5"
            textAnchor="middle"
            fontFamily={fonts.sans}
          >
            J.A.R.V.I.S
          </SvgText>
        </Svg>

        {/* bright inner ring */}
        <Spin duration={active ? 2500 : 7000} size={SIZE}>
          <Svg {...box}>
            <Circle cx="100" cy="100" r="46" fill="none" stroke={c} strokeOpacity={0.22} strokeWidth={6} strokeDasharray="64 6 96 6 111 6" />
            <Circle cx="100" cy="100" r="46" fill="none" stroke={c} strokeWidth={2.5} strokeDasharray="64 6 96 6 111 6" />
          </Svg>
        </Spin>
      </Animated.View>
    </View>
  );
}
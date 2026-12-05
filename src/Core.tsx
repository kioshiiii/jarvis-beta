// src/Core.tsx
import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, GestureResponderEvent, PanResponder, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { colors, fonts } from "./theme";

export type Mode = "idle" | "listening" | "thinking" | "speaking";

type Tone = { b: string; s: string; p: string }; // bright, soft, pale
const NORMAL: Tone = { b: colors.primary, s: "#3a9fd0", p: "#b4ecf7" };
const LISTEN: Tone = { b: colors.warn, s: "#c47f22", p: "#ffe2b0" };

const S = 224;
const rad = (a: number) => (a * Math.PI) / 180;
const pt = (r: number, a: number) => ({ x: 100 + r * Math.cos(rad(a)), y: 100 + r * Math.sin(rad(a)) });
const arcD = (r: number, a0: number, len: number) => {
  const l = Math.min(len, 359.9);
  const p0 = pt(r, a0), p1 = pt(r, a0 + l);
  return `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}A${r} ${r} 0 ${l > 180 ? 1 : 0} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
};

/* ---------- small SVG pieces ---------- */
const Frame = ({ children }: { children: React.ReactNode }) => (
  <Svg width={S} height={S} viewBox="0 0 200 200">{children}</Svg>
);
const Ring = ({ r, w, o, c }: { r: number; w: number; o: number; c: string }) => (
  <Circle cx="100" cy="100" r={r} fill="none" stroke={c} strokeWidth={w} strokeOpacity={o} />
);
const Arc = ({ r, a0, len, w, o, c }: { r: number; a0: number; len: number; w: number; o: number; c: string }) => (
  <Path d={arcD(r, a0, len)} fill="none" stroke={c} strokeWidth={w} strokeOpacity={o} />
);
const Dots = ({ r, a0, a1, pitch, w, o, c }: { r: number; a0: number; a1: number; pitch: number; w: number; o: number; c: string }) => (
  <Path
    d={arcD(r, a0, a1 - a0)} fill="none" stroke={c} strokeWidth={w} strokeOpacity={o}
    strokeLinecap="round" strokeDasharray={`0.1 ${(r * pitch * Math.PI) / 180 - 0.1}`}
  />
);
const Sq = ({ r, a, w, h, o, c }: { r: number; a: number; w: number; h: number; o: number; c: string }) => {
  const p = pt(r, a);
  return <Rect x={p.x - w / 2} y={p.y - h / 2} width={w} height={h} fill={c} fillOpacity={o} transform={`rotate(${a} ${p.x} ${p.y})`} />;
};
const RBox = ({ r, a, rl, tg, cr, o, c }: { r: number; a: number; rl: number; tg: number; cr: number; o: number; c: string }) => {
  const p = pt(r, a);
  return (
    <Rect
      x={p.x - rl / 2} y={p.y - tg / 2} width={rl} height={tg} rx={cr}
      fill="none" stroke={c} strokeWidth={0.8} strokeOpacity={o}
      transform={`rotate(${a} ${p.x} ${p.y})`}
    />
  );
};

/* ---------- HUD layers (memoized so the app clock doesn't rebuild them) ---------- */
const ArtGlow = memo(({ c }: { c: Tone }) => (
  <Frame>
    <Defs>
      <RadialGradient id="halo" cx="100" cy="100" r="98" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor={c.b} stopOpacity="0.28" />
        <Stop offset="0.6" stopColor={c.b} stopOpacity="0.08" />
        <Stop offset="1" stopColor={c.b} stopOpacity="0" />
      </RadialGradient>
    </Defs>
    <Circle cx="100" cy="100" r="98" fill="url(#halo)" />
  </Frame>
));

const ArtA = memo(({ c }: { c: Tone }) => (
  <Frame>
    <Ring r={96} w={0.9} o={0.45} c={c.s} />
    <Arc r={96} a0={-42} len={72} w={2.2} o={0.85} c={c.b} />
    <Arc r={96} a0={30} len={72} w={3.4} o={0.95} c={c.b} />
    <Arc r={96} a0={-100} len={13} w={3.2} o={0.9} c={c.b} />
    <Arc r={96} a0={-145} len={13} w={3} o={0.8} c={c.b} />
    {[0, 1, 2, 3, 4].map((i) => <Arc key={i} r={96} a0={-61 + i * 2.7} len={1.8} w={3} o={0.85} c={c.b} />)}
    <Dots r={88.5} a0={-97} a1={-82} pitch={2.5} w={1.3} o={0.7} c={c.b} />
  </Frame>
));

const ArtB = memo(({ c }: { c: Tone }) => (
  <Frame>
    <Ring r={85.7} w={0.7} o={0.25} c={c.s} />
    <Arc r={85.7} a0={-68} len={39} w={0.9} o={0.8} c={c.b} />
    {Array.from({ length: 9 }).map((_, i) => (
      <Sq key={i} r={81.4} a={23 + i * 6.25} w={3.8 - i * 0.27} h={3.8 - i * 0.27} o={0.9 - i * 0.08} c={c.b} />
    ))}
    <Dots r={80} a0={100} a1={260} pitch={5} w={1.3} o={0.5} c={c.s} />
    <Arc r={76} a0={114} len={29} w={6} o={0.28} c={c.s} />
    <Arc r={76} a0={-97} len={27} w={6} o={0.26} c={c.s} />
  </Frame>
));

const ArtC = memo(({ c }: { c: Tone }) => (
  <Frame>
    <Arc r={63.5} a0={-128} len={138} w={0.7} o={0.6} c={c.s} />
    <Arc r={61.5} a0={-128} len={32} w={0.6} o={0.5} c={c.s} />
    <Ring r={60.6} w={0.6} o={0.3} c={c.s} />
    <Arc r={60.6} a0={70} len={28} w={1.6} o={0.9} c={c.b} />
    <Sq r={63.5} a={-128} w={6} h={0.7} o={0.7} c={c.s} />
    <Sq r={63.5} a={10} w={6} h={0.7} o={0.7} c={c.s} />
    {[0, 1, 2, 3, 4].map((i) => {
      const p = pt(58, -80 + i * 6);
      return <Circle key={i} cx={p.x} cy={p.y} r={0.7 + i * 0.28} fill={c.b} fillOpacity={0.85} />;
    })}
  </Frame>
));

const ArtD = memo(({ c }: { c: Tone }) => (
  <Frame>
    {Array.from({ length: 14 }).map((_, i) => <RBox key={`r${i}`} r={55.5} a={-89 + i * 7.4} rl={6} tg={4.2} cr={1.1} o={0.85} c={c.b} />)}
    <Dots r={51.5} a0={-89} a1={7} pitch={2} w={1.1} o={0.45} c={c.s} />
    {Array.from({ length: 18 }).map((_, i) => <RBox key={`b${i}`} r={53.7} a={66 + i * 4.3} rl={3.2} tg={2.6} cr={0.8} o={0.8} c={c.b} />)}
    <Dots r={49} a0={66} a1={139} pitch={2.2} w={1.1} o={0.4} c={c.s} />
  </Frame>
));

// 22 gauge bars drawn as dashed thick arcs, brighter toward the top
const GAUGE: [number, number, number][] = [[0, 6, 0.35], [6, 6, 0.55], [12, 5, 0.8], [17, 5, 1]];
const ArtE = memo(({ c }: { c: Tone }) => {
  const gap = (51 * 3.17 * Math.PI) / 180 - 1.3;
  return (
    <Frame>
      {GAUGE.map(([start, n, o]) => (
        <Path
          key={start}
          d={arcD(51, 155.5 + start * 3.17 - 0.73, (n - 1) * 3.17 + 1.46)}
          fill="none" stroke={c.p} strokeWidth={8} strokeOpacity={o} strokeDasharray={`1.3 ${gap}`}
        />
      ))}
      <Arc r={45.7} a0={-170} len={160} w={0.6} o={0.3} c={c.s} />
      <Arc r={45.7} a0={10} len={150} w={0.6} o={0.25} c={c.s} />
    </Frame>
  );
});

const ArtF = memo(({ c }: { c: Tone }) => (
  <Frame>
    {Array.from({ length: 8 }).map((_, k) => {
      const d = -80 + 46.9 * k;
      const p = pt(39.4, d);
      return (
        <React.Fragment key={k}>
          <Arc r={39.4} a0={d + 3} len={40.9} w={5} o={0.16} c={c.b} />
          <Arc r={39.4} a0={d + 3} len={40.9} w={1.9} o={1} c={c.b} />
          <Circle cx={p.x} cy={p.y} r={1.3} fill={c.b} />
        </React.Fragment>
      );
    })}
    <Circle cx="100" cy="100" r="38" fill={c.s} fillOpacity={0.05} />
  </Frame>
));

const ArtRipple = memo(({ c }: { c: Tone }) => (
  <Frame><Ring r={96} w={1.6} o={1} c={c.b} /></Frame>
));

const ArtTouch = memo(({ c }: { c: Tone }) => (
  <Svg width={64} height={64} viewBox="0 0 64 64">
    <Defs>
      <RadialGradient id="tg" cx="32" cy="32" r="32" gradientUnits="userSpaceOnUse">
        <Stop offset="0" stopColor={c.b} stopOpacity="0.5" />
        <Stop offset="1" stopColor={c.b} stopOpacity="0" />
      </RadialGradient>
    </Defs>
    <Circle cx="32" cy="32" r="32" fill="url(#tg)" />
  </Svg>
));

/* ---------- a layer that spins/sways, shifts with touch (parallax) and takes flick boost ---------- */
type LayerProps = {
  duration?: number; reverse?: boolean; swayDeg?: number; swayMs?: number;
  depth: number; px: Animated.Value; py: Animated.Value;
  boost?: Animated.Value; pulse?: Animated.Value; children: React.ReactNode;
};
function Layer({ duration, reverse, swayDeg, swayMs, depth, px, py, boost, pulse, children }: LayerProps) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    let loop: Animated.CompositeAnimation | undefined;
    if (swayDeg && swayMs) {
      loop = Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: swayMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: swayMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]));
    } else if (duration) {
      loop = Animated.loop(Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true }));
    }
    loop?.start();
    return () => loop?.stop();
  }, [duration, swayDeg, swayMs, v]);

  const transform = useMemo(() => {
    const rot = swayDeg
      ? v.interpolate({ inputRange: [0, 1], outputRange: [`${-swayDeg}deg`, `${swayDeg}deg`] })
      : v.interpolate({ inputRange: [0, 1], outputRange: reverse ? ["360deg", "0deg"] : ["0deg", "360deg"] });
    const tf: any[] = [
      { translateX: px.interpolate({ inputRange: [-1, 1], outputRange: [-depth * 3, depth * 3] }) },
      { translateY: py.interpolate({ inputRange: [-1, 1], outputRange: [-depth * 3, depth * 3] }) },
      { rotate: rot },
    ];
    if (boost) tf.push({ rotate: boost.interpolate({ inputRange: [0, 360], outputRange: ["0deg", "360deg"] }) });
    if (pulse) tf.push({ scale: pulse });
    return tf;
  }, [swayDeg, reverse, depth, px, py, boost, pulse, v]);

  return <Animated.View style={[StyleSheet.absoluteFill, { transform }]}>{children}</Animated.View>;
}

/* ---------- the core ---------- */
type Props = { mode: Mode; small: boolean; onTap?: () => void; onLongPress?: () => void };

export function Core({ mode, small, onTap, onLongPress }: Props) {
  const size = small ? 96 : S;
  const active = mode !== "idle";
  const c = mode === "listening" ? LISTEN : NORMAL;

  // touch state
  const px = useRef(new Animated.Value(0)).current;
  const py = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  const touchOn = useRef(new Animated.Value(0)).current;
  const fPulse = useRef(new Animated.Value(1)).current;
  const bA = useRef(new Animated.Value(0)).current;
  const bB = useRef(new Animated.Value(0)).current;
  const bD = useRef(new Animated.Value(0)).current;
  const bF = useRef(new Animated.Value(0)).current;
  const rp = useRef([1, 1, 1].map((n) => new Animated.Value(n))).current;
  const rpIdx = useRef(0);

  // small / large size
  const scale = useRef(new Animated.Value(small ? 96 / S : 1)).current;
  useEffect(() => {
    Animated.timing(scale, { toValue: small ? 96 / S : 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [small, scale]);

  // breathing glow
  const breathe = useRef(new Animated.Value(0)).current;
  const breatheMs = mode === "speaking" ? 500 : mode === "thinking" ? 900 : 4000;
  useEffect(() => {
    breathe.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breathe, { toValue: 1, duration: breatheMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breathe, { toValue: 0, duration: breatheMs / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breatheMs, breathe]);
  const glowScale = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.05] });
  const glowOpacity = breathe.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });

  // inner ring pulses while speaking
  useEffect(() => {
    if (mode !== "speaking") { fPulse.setValue(1); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(fPulse, { toValue: 1.04, duration: 130, useNativeDriver: true }),
      Animated.timing(fPulse, { toValue: 1, duration: 130, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [mode, fPulse]);

  // ripple
  const spawn = useCallback(() => {
    const v = rp[rpIdx.current++ % rp.length];
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 1300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [rp]);
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    spawn(); // ripple whenever the mode changes
  }, [mode, spawn]);

  // flick -> spin boost with friction (runs only while moving)
  const engine = useRef<{ flick(v: number): void; fling(v: number): void; stop(): void } | null>(null);
  if (!engine.current) {
    const st = { v: 0, flick: null as number | null, running: false, raf: 0, last: 0, A: 0, B: 0, D: 0, F: 0 };
    const tick = (now: number) => {
      const dt = st.last === 0 ? 0.016 : Math.min((now - st.last) / 1000, 0.05);
      st.last = now;
      if (st.flick !== null) { st.v += (st.flick - st.v) * Math.min(1, dt * 14); st.flick = null; }
      else st.v *= Math.exp(-dt * 1.6);
      const d = dt * st.v * 57.2958;
      st.A += d * 0.8; st.B -= d * 0.5; st.D -= d * 1.0; st.F += d * 1.2;
      bA.setValue(st.A); bB.setValue(st.B); bD.setValue(st.D); bF.setValue(st.F);
      if (Math.abs(st.v) > 0.02 || st.flick !== null) st.raf = requestAnimationFrame(tick);
      else st.running = false;
    };
    const kick = () => { if (!st.running) { st.running = true; st.last = 0; st.raf = requestAnimationFrame(tick); } };
    engine.current = {
      flick: (v) => { st.flick = v; kick(); },
      fling: (v) => { st.v = v; kick(); },
      stop: () => { cancelAnimationFrame(st.raf); st.running = false; },
    };
  }
  useEffect(() => () => engine.current?.stop(), []);

  // gestures
  const tapRef = useRef(onTap); tapRef.current = onTap;
  const longRef = useRef(onLongPress); longRef.current = onLongPress;
  const moved = useRef(false);
  const longFired = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (holdTimer.current) clearTimeout(holdTimer.current); }, []);

  const clamp = (n: number, m: number) => Math.max(-m, Math.min(m, n));
  const clearHold = () => { if (holdTimer.current) { clearTimeout(holdTimer.current); holdTimer.current = null; } };
  const setPos = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    px.setValue(clamp((locationX - S / 2) / (S / 2), 1));
    py.setValue(clamp((locationY - S / 2) / (S / 2), 1));
  };
  const letGo = () => {
    Animated.spring(px, { toValue: 0, friction: 5, useNativeDriver: true }).start();
    Animated.spring(py, { toValue: 0, friction: 5, useNativeDriver: true }).start();
    Animated.spring(press, { toValue: 1, friction: 4, useNativeDriver: true }).start();
    Animated.timing(touchOn, { toValue: 0, duration: 180, useNativeDriver: true }).start();
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        moved.current = false;
        longFired.current = false;
        setPos(e);
        Animated.spring(press, { toValue: 0.95, useNativeDriver: true }).start();
        Animated.timing(touchOn, { toValue: 1, duration: 120, useNativeDriver: true }).start();
        clearHold();
        holdTimer.current = setTimeout(() => {
          if (moved.current) return;
          longFired.current = true;
          spawn();
          longRef.current?.();
        }, 500);
      },
      onPanResponderMove: (e, g) => {
        setPos(e);
        if (Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8) { moved.current = true; clearHold(); }
        engine.current?.flick(clamp(g.vx * 1000 * 0.008, 8));
      },
      onPanResponderRelease: (_, g) => {
        clearHold();
        if (!moved.current && !longFired.current) {
          spawn();
          tapRef.current?.();
        } else if (moved.current) {
          engine.current?.fling(clamp(g.vx * 1000 * 0.008 * 1.4, 8));
        }
        letGo();
      },
      onPanResponderTerminate: () => { clearHold(); letGo(); },
    })
  ).current;

  // tilt toward the finger
  const rotateX = useMemo(() => py.interpolate({ inputRange: [-1, 1], outputRange: ["18deg", "-18deg"] }), [py]);
  const rotateY = useMemo(() => px.interpolate({ inputRange: [-1, 1], outputRange: ["-18deg", "18deg"] }), [px]);
  const touchX = useMemo(() => px.interpolate({ inputRange: [-1, 1], outputRange: [-S / 2, S / 2] }), [px]);
  const touchY = useMemo(() => py.interpolate({ inputRange: [-1, 1], outputRange: [-S / 2, S / 2] }), [py]);

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={{ width: S, height: S, transform: [{ scale }] }} {...pan.panHandlers}>
        <Animated.View
          pointerEvents="none"
          style={{ width: S, height: S, transform: [{ perspective: 700 }, { rotateX }, { rotateY }, { scale: press }] }}
        >
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: glowOpacity, transform: [{ scale: glowScale }] }]}>
            <ArtGlow c={c} />
          </Animated.View>

          <Layer depth={0} px={px} py={py} duration={active ? 24000 : 60000} boost={bA}><ArtA c={c} /></Layer>
          <Layer depth={0.5} px={px} py={py} duration={active ? 30000 : 80000} reverse boost={bB}><ArtB c={c} /></Layer>
          <Layer depth={1} px={px} py={py} swayDeg={active ? 11 : 7} swayMs={active ? 7000 : 25000}><ArtC c={c} /></Layer>
          <Layer depth={1.5} px={px} py={py} duration={active ? 26000 : 70000} reverse boost={bD}><ArtD c={c} /></Layer>
          <Layer depth={2} px={px} py={py} swayDeg={4.6} swayMs={15700}><ArtE c={c} /></Layer>
          <Layer depth={2.5} px={px} py={py} duration={active ? 3200 : 18000} boost={bF} pulse={fPulse}><ArtF c={c} /></Layer>

          {rp.map((v, i) => (
            <Animated.View
              key={i}
              style={[StyleSheet.absoluteFill, {
                opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0] }),
                transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.08, 1] }) }],
              }]}
            >
              <ArtRipple c={c} />
            </Animated.View>
          ))}

          <Animated.View
            style={{
              position: "absolute", left: S / 2 - 32, top: S / 2 - 32, width: 64, height: 64,
              opacity: touchOn, transform: [{ translateX: touchX }, { translateY: touchY }, { scale: touchOn }],
            }}
          >
            <ArtTouch c={c} />
          </Animated.View>
        </Animated.View>

        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <Text style={{ fontFamily: fonts.sans, fontSize: 8.5, letterSpacing: 1.4, color: "#b8d4dd" }}>J.A.R.V.I.S</Text>
        </View>
      </Animated.View>
    </View>
  );
}
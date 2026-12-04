import React from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Pattern, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { colors } from "./theme";

/** Top glow + faint grid, like .hud-bg / .hud-grid. */
export function Background() {
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id="glow" cx="50%" cy="0%" rx="90%" ry="45%" fx="50%" fy="0%">
          <Stop offset="0" stopColor={colors.primary} stopOpacity="0.12" />
          <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
        </RadialGradient>
        <Pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
          <Path d="M28 0H0V28" fill="none" stroke={colors.primary} strokeOpacity="0.06" strokeWidth="1" />
        </Pattern>
        <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.background} stopOpacity="0" />
          <Stop offset="0.7" stopColor={colors.background} stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={colors.background} />
      <Rect width="100%" height="100%" fill="url(#glow)" />
      <Rect width="100%" height="100%" fill="url(#grid)" />
      <Rect width="100%" height="100%" fill="url(#fade)" />
    </Svg>
  );
}

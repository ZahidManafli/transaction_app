// Design system for the BirCib mobile app — a small Material-3-inspired token
// set built on plain StyleSheet (no NativeWind: only a release-candidate
// version exists for this Expo SDK). Components build StyleSheet.create()
// objects from these tokens instead of className strings.
import { Platform } from "react-native";

export const colors = {
  white: "#ffffff",
  black: "#000000",

  // Neutrals
  gray50: "#f9fafb",
  gray100: "#f3f4f6",
  gray200: "#e5e7eb",
  gray300: "#d1d5db",
  gray400: "#9ca3af",
  gray500: "#6b7280",
  gray600: "#4b5563",
  gray700: "#374151",
  gray800: "#1f2937",
  gray900: "#111827",

  // Brand (red) — primary tonal ramp
  primary50: "#fef2f2",
  primary100: "#fee2e2",
  primary200: "#fecaca",
  primary400: "#f87171",
  primary500: "#ef4444",
  primary600: "#dc2626",
  primary700: "#b91c1c",
  primary800: "#991b1b",
  primary900: "#7f1d1d",

  blue50: "#eff6ff",
  blue100: "#dbeafe",
  blue200: "#bfdbfe",
  blue500: "#3b82f6",
  blue600: "#2563eb",
  blue700: "#1d4ed8",
  blue800: "#1e40af",
  blue900: "#1e3a8a",

  green50: "#f0fdf4",
  green100: "#dcfce7",
  green200: "#bbf7d0",
  green600: "#16a34a",
  green700: "#15803d",
  green800: "#166534",

  red50: "#fef2f2",
  red100: "#fee2e2",
  red200: "#fecaca",
  red500: "#ef4444",
  red600: "#dc2626",
  red700: "#b91c1c",
  red800: "#991b1b",

  purple50: "#faf5ff",
  purple100: "#f3e8ff",
  purple200: "#e9d5ff",
  purple500: "#a855f7",
  purple600: "#9333ea",
  purple700: "#7e22ce",

  yellow100: "#fef9c3",
  yellow500: "#eab308",
  yellow600: "#ca8a04",
  yellow700: "#a16207",

  indigo100: "#e0e7ff",

  // Semantic aliases used by the redesigned screens
  surface: "#ffffff",
  surfaceAlt: "#f7f7f9",
  background: "#f4f4f6",
  border: "#e8e8ec",
  textPrimary: "#15161a",
  textSecondary: "#6b6f7b",
  textMuted: "#9497a3",
  overlay: "rgba(17,17,20,0.55)",
};
// Back-compat alias (red600 was the old brand token name).
colors.red600 = colors.primary600;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  "2xl": 32,
  "3xl": 40,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  "2xl": 28,
  full: 999,
};

export const fontSize = {
  xs: 12,
  sm: 13,
  base: 14,
  md: 15,
  lg: 18,
  xl: 20,
  "2xl": 26,
  "3xl": 34,
};

// Material-3-ish type scale. Use these instead of ad hoc fontSize/fontWeight
// pairs for new/redesigned screens.
export const type = {
  display: { fontSize: 32, fontWeight: "700", letterSpacing: -0.5 },
  headline: { fontSize: 22, fontWeight: "700", letterSpacing: -0.2 },
  title: { fontSize: 17, fontWeight: "600" },
  titleSm: { fontSize: 15, fontWeight: "600" },
  body: { fontSize: 14, fontWeight: "400" },
  bodyMedium: { fontSize: 14, fontWeight: "500" },
  label: { fontSize: 12, fontWeight: "600", letterSpacing: 0.3 },
  caption: { fontSize: 11, fontWeight: "500", letterSpacing: 0.2 },
};

// Soft elevation presets (Android `elevation` + iOS shadow props combined).
export const shadow = {
  none: {},
  xs: Platform.select({
    android: { elevation: 1 },
    default: {
      shadowColor: "#0f1115",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 2,
    },
  }),
  sm: Platform.select({
    android: { elevation: 3 },
    default: {
      shadowColor: "#0f1115",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 6,
    },
  }),
  md: Platform.select({
    android: { elevation: 6 },
    default: {
      shadowColor: "#0f1115",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.12,
      shadowRadius: 14,
    },
  }),
  lg: Platform.select({
    android: { elevation: 12 },
    default: {
      shadowColor: "#0f1115",
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.16,
      shadowRadius: 24,
    },
  }),
};

// Shared primitives used across screens/modals for a consistent look.
export const common = {
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  heading: {
    ...type.title,
    color: colors.textPrimary,
  },
  label: {
    ...type.label,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    textTransform: "uppercase",
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: fontSize.base,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    ...shadow.sm,
  },
  // Full-screen bottom-sheet-style modal shell (see components/ui/Sheet.jsx).
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: "flex-end",
  },
  modalCard: {
    width: "100%",
    maxHeight: "92%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius["2xl"],
    borderTopRightRadius: radius["2xl"],
    overflow: "hidden",
    ...shadow.lg,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  modalFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dragHandle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.gray300,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
};

export function button(bg, fg) {
  return {
    container: {
      backgroundColor: bg,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.md,
      alignItems: "center",
      justifyContent: "center",
    },
    text: {
      color: fg,
      fontWeight: "600",
      fontSize: fontSize.base,
    },
  };
}

// Android ripple feedback for Pressable — spread as `android_ripple={ripple()}`.
export function ripple(color = "rgba(0,0,0,0.08)") {
  return Platform.OS === "android" ? { color, borderless: false } : undefined;
}

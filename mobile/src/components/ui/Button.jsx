import { Pressable, Text, View, ActivityIndicator, StyleSheet } from "react-native";
import Icon from "./Icon";
import { colors, spacing, radius, fontSize, ripple } from "../../styles/theme";

const VARIANTS = {
  primary: { bg: colors.primary600, fg: colors.white, pressedBg: colors.primary700 },
  secondary: { bg: colors.gray100, fg: colors.gray800, pressedBg: colors.gray200 },
  outline: { bg: "transparent", fg: colors.primary600, pressedBg: colors.primary50, border: colors.primary200 },
  ghost: { bg: "transparent", fg: colors.gray700, pressedBg: colors.gray100 },
  danger: { bg: colors.red600, fg: colors.white, pressedBg: colors.red700 },
};

const SIZES = {
  sm: { paddingVertical: 8, paddingHorizontal: 14, fontSize: fontSize.sm, iconSize: 16, radius: radius.md },
  md: { paddingVertical: 13, paddingHorizontal: 18, fontSize: fontSize.base, iconSize: 18, radius: radius.lg },
  lg: { paddingVertical: 16, paddingHorizontal: 22, fontSize: fontSize.md, iconSize: 20, radius: radius.lg },
};

export default function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon,
  iconPosition = "left",
  disabled = false,
  loading = false,
  fullWidth = true,
  style,
}) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  const s = SIZES[size] || SIZES.md;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      android_ripple={ripple(variant === "primary" || variant === "danger" ? "rgba(255,255,255,0.25)" : undefined)}
      style={({ pressed }) => [
        styles.base,
        {
          paddingVertical: s.paddingVertical,
          paddingHorizontal: s.paddingHorizontal,
          borderRadius: s.radius,
          borderWidth: v.border ? 1.5 : 0,
          borderColor: v.border,
          width: fullWidth ? "100%" : undefined,
          opacity: isDisabled ? 0.5 : 1,
          backgroundColor: pressed && !isDisabled ? v.pressedBg : v.bg,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={v.fg} />
      ) : (
        <View style={styles.content}>
          {icon && iconPosition === "left" && <Icon name={icon} size={s.iconSize} color={v.fg} />}
          <Text style={[styles.label, { color: v.fg, fontSize: s.fontSize }]} numberOfLines={1}>
            {label}
          </Text>
          {icon && iconPosition === "right" && <Icon name={icon} size={s.iconSize} color={v.fg} />}
        </View>
      )}
    </Pressable>
  );
}

export function IconButton({ name, onPress, size = 20, color = colors.gray700, background, style, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={ripple()}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: background ?? (pressed ? colors.gray100 : "transparent"), opacity: disabled ? 0.4 : 1 },
        style,
      ]}
      hitSlop={8}
    >
      <Icon name={name} size={size} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  label: {
    fontWeight: "600",
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});

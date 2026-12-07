import { Ionicons } from "@expo/vector-icons";

// Thin wrapper so the whole app references icons through one place.
// Uses Ionicons' name set — see https://icons.expo.fyi
export default function Icon({ name, size = 20, color, style }) {
  return <Ionicons name={name} size={size} color={color} style={style} />;
}

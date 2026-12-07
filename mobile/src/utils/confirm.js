import { Alert } from "react-native";

// RN has no synchronous window.confirm() equivalent; wrap Alert.alert in a Promise.
export function confirmAsync(message, title = "Please confirm") {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: "OK", onPress: () => resolve(true) },
    ]);
  });
}

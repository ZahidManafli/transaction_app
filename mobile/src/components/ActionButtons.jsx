import { View, StyleSheet } from "react-native";
import Button from "./ui/Button";
import { spacing } from "../styles/theme";

export default function ActionButtons({ onAddCard, onAddTransaction }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Button label="Add Transaction" icon="add-circle-outline" variant="primary" onPress={onAddTransaction} />
      </View>
      <View style={{ flex: 1 }}>
        <Button label="Add Card" icon="card-outline" variant="secondary" onPress={onAddCard} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
});

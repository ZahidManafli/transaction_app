import { useState } from "react";
import { View, Text, Pressable, FlatList, StyleSheet } from "react-native";
import Icon from "./ui/Icon";
import Sheet from "./ui/Sheet";
import { confirmAsync } from "../utils/confirm";
import { colors, spacing, radius, fontSize, type, ripple } from "../styles/theme";

export default function CardSelector({ cards, selected, onSelect, onDelete }) {
  const [open, setOpen] = useState(false);

  if (cards.length === 0) return null;

  const selectedCard = cards.find((c) => c.id === selected);

  const handleDelete = async () => {
    const confirmed = await confirmAsync(
      `Are you sure you want to delete card ${selectedCard?.cardNumber}? This will also delete all its transactions.`,
      "Delete card"
    );
    if (confirmed) onDelete(selected);
  };

  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.selectBox, pressed && styles.selectBoxPressed]}
        android_ripple={ripple()}
        onPress={() => setOpen(true)}
      >
        <View style={styles.selectIconWrap}>
          <Icon name="card-outline" size={16} color={colors.primary600} />
        </View>
        <Text style={styles.selectText} numberOfLines={1}>
          {selectedCard?.cardNumber || "Select a card"}
        </Text>
        <Icon name="chevron-down" size={18} color={colors.gray400} />
      </Pressable>

      {!!selectedCard && (
        <Pressable
          onPress={handleDelete}
          disabled={cards.length === 1}
          android_ripple={ripple("rgba(220,38,38,0.12)")}
          style={({ pressed }) => [
            styles.deleteButton,
            cards.length === 1 && styles.deleteButtonDisabled,
            pressed && cards.length > 1 && styles.deleteButtonPressed,
          ]}
        >
          <Icon name="trash-outline" size={18} color={cards.length === 1 ? colors.gray400 : colors.red600} />
        </Pressable>
      )}

      <Sheet visible={open} onClose={() => setOpen(false)} title="Select a card" maxHeightPct="70%">
        <FlatList
          data={cards}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [
                styles.option,
                item.id === selected && styles.optionSelected,
                pressed && styles.optionPressed,
              ]}
              android_ripple={ripple()}
              onPress={() => {
                onSelect(item.id);
                setOpen(false);
              }}
            >
              <View style={[styles.optionIconWrap, item.id === selected && styles.optionIconWrapSelected]}>
                <Icon
                  name="card"
                  size={18}
                  color={item.id === selected ? colors.primary600 : colors.gray400}
                />
              </View>
              <Text style={[styles.optionText, item.id === selected && styles.optionTextSelected]}>
                {item.cardNumber}
              </Text>
              {item.id === selected && <Icon name="checkmark-circle" size={20} color={colors.primary600} />}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginBottom: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  selectBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  selectBoxPressed: {
    backgroundColor: colors.gray50,
  },
  selectIconWrap: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    backgroundColor: colors.primary50,
    alignItems: "center",
    justifyContent: "center",
  },
  selectText: {
    ...type.bodyMedium,
    color: colors.textPrimary,
    flex: 1,
  },
  deleteButton: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.red50,
  },
  deleteButtonDisabled: {
    backgroundColor: colors.gray100,
  },
  deleteButtonPressed: {
    backgroundColor: colors.red100,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  optionSelected: {
    backgroundColor: colors.primary50,
  },
  optionPressed: {
    backgroundColor: colors.gray50,
  },
  optionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.gray100,
    alignItems: "center",
    justifyContent: "center",
  },
  optionIconWrapSelected: {
    backgroundColor: colors.primary100,
  },
  optionText: {
    ...type.bodyMedium,
    color: colors.textPrimary,
    flex: 1,
  },
  optionTextSelected: {
    color: colors.primary700,
    fontWeight: "700",
  },
});

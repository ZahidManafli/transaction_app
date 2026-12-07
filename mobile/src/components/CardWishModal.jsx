import { useState, useEffect } from "react";
import { View, Text, TextInput, Alert, ScrollView, StyleSheet } from "react-native";
import { db } from "../firebase/client";
import { doc, updateDoc } from "firebase/firestore";
import Icon from "./ui/Icon";
import Button, { IconButton } from "./ui/Button";
import Sheet from "./ui/Sheet";
import { colors, spacing, radius, fontSize, type } from "../styles/theme";

const MONTH_RE = /^\d{4}-\d{2}$/;

const formatMonthLabel = (monthKey) => {
  const [year, month] = monthKey.split("-");
  const date = new Date(Number(year), parseInt(month, 10) - 1);
  return date.toLocaleString("default", { month: "short" }) + " " + year;
};

function Field({ icon, label, hint, disabled, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, focused && styles.inputRowFocused, disabled && styles.inputRowDisabled]}>
        <Icon name={icon} size={18} color={focused ? colors.purple600 : colors.gray400} />
        <TextInput
          style={styles.inputField}
          placeholderTextColor={colors.textMuted}
          editable={!disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...props}
        />
      </View>
      {!!hint && <Text style={styles.helperText}>{hint}</Text>}
    </View>
  );
}

export default function CardWishModal({ card, onClose, onUpdate }) {
  const [wishes, setWishes] = useState([]);
  const [newWishMonth, setNewWishMonth] = useState("");
  const [newWishAmount, setNewWishAmount] = useState("");
  const [editingMonth, setEditingMonth] = useState(null);

  useEffect(() => {
    if (card && card.wishes) {
      setWishes(card.wishes);
    }
  }, [card]);

  const handleEditWish = (wish) => {
    if (editingMonth === wish.month) return;
    setNewWishMonth(wish.month);
    setNewWishAmount(wish.targetAmount.toString());
    setEditingMonth(wish.month);
  };

  const handleCancelEdit = () => {
    setNewWishMonth("");
    setNewWishAmount("");
    setEditingMonth(null);
  };

  const handleAddWish = () => {
    if (newWishMonth && newWishAmount) {
      const wishExists = wishes.find((w) => w.month === newWishMonth);
      if (wishExists && editingMonth === newWishMonth) {
        setWishes(
          wishes.map((w) => (w.month === newWishMonth ? { ...w, targetAmount: Number(newWishAmount) } : w))
        );
      } else if (wishExists && editingMonth !== newWishMonth) {
        Alert.alert(
          "Wish already exists",
          `A wish already exists for ${formatMonthLabel(newWishMonth)}. Please edit the existing wish instead.`
        );
        return;
      } else {
        setWishes([...wishes, { month: newWishMonth, targetAmount: Number(newWishAmount) }]);
      }
      handleCancelEdit();
    }
  };

  const handleDeleteWish = (month) => {
    if (editingMonth === month) handleCancelEdit();
    setWishes(wishes.filter((w) => w.month !== month));
  };

  const handleSave = async () => {
    try {
      await updateDoc(doc(db, "cards", card.id), { wishes });
      onUpdate({ ...card, wishes });
      onClose();
    } catch (err) {
      console.error("Failed to update wishes", err);
      Alert.alert("Error", "Failed to save wishes. Please try again.");
    }
  };

  const monthValid = MONTH_RE.test(newWishMonth);
  const canAdd = monthValid && newWishAmount;

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Savings Wishes"
      maxHeightPct="90%"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Save Wishes"
              variant="primary"
              icon="checkmark-circle-outline"
              style={{ backgroundColor: colors.purple600 }}
              onPress={handleSave}
            />
          </View>
        </>
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.formBox}>
          <View style={styles.formBoxHeader}>
            <View style={styles.formBoxIcon}>
              <Icon name={editingMonth ? "create-outline" : "add-circle-outline"} size={16} color={colors.purple600} />
            </View>
            <Text style={styles.formTitle}>
              {editingMonth ? `Edit Wish for ${formatMonthLabel(editingMonth)}` : "Add New Wish"}
            </Text>
          </View>

          <Field
            icon="calendar-outline"
            label="Target Month (YYYY-MM)"
            placeholder="2025-12"
            value={newWishMonth}
            onChangeText={setNewWishMonth}
            disabled={editingMonth !== null}
          />

          <Field
            icon="star-outline"
            label="Target Amount (₼)"
            keyboardType="decimal-pad"
            placeholder="3000.00"
            value={newWishAmount}
            onChangeText={setNewWishAmount}
            hint="The amount you want to accumulate by this month"
          />

          <View style={styles.formActions}>
            {editingMonth && (
              <View style={{ flex: 1 }}>
                <Button label="Cancel" variant="secondary" size="sm" onPress={handleCancelEdit} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Button
                label={editingMonth ? "Update Wish" : "Add Wish"}
                variant="primary"
                size="sm"
                style={{ backgroundColor: colors.purple600 }}
                disabled={!canAdd}
                onPress={handleAddWish}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Current Wishes</Text>
        {wishes.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="star-outline" size={28} color={colors.gray300} />
            <Text style={styles.emptyText}>No wishes set</Text>
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {wishes.map((wish) => (
              <View key={wish.month} style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Icon name="star-outline" size={18} color={colors.purple600} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{formatMonthLabel(wish.month)}</Text>
                  <Text style={styles.rowSubtitle}>Target: {wish.targetAmount.toFixed(2)} ₼</Text>
                </View>
                <View style={styles.rowActions}>
                  <IconButton name="create-outline" size={18} color={colors.blue600} onPress={() => handleEditWish(wish)} />
                  <IconButton name="trash-outline" size={18} color={colors.red600} onPress={() => handleDeleteWish(wish.month)} />
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: spacing.lg },
  field: { gap: spacing.xs, marginBottom: spacing.md },
  label: {
    ...type.label,
    color: colors.textSecondary,
    textTransform: "uppercase",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
  },
  inputRowFocused: {
    borderColor: colors.purple500,
    backgroundColor: colors.purple50,
  },
  inputRowDisabled: {
    backgroundColor: colors.gray100,
  },
  inputField: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: fontSize.base,
    color: colors.textPrimary,
  },
  helperText: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  formBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  formBoxHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  formBoxIcon: {
    width: 26,
    height: 26,
    borderRadius: radius.md,
    backgroundColor: colors.purple50,
    alignItems: "center",
    justifyContent: "center",
  },
  formTitle: {
    ...type.bodyMedium,
    color: colors.textPrimary,
  },
  formActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  sectionTitle: {
    ...type.label,
    color: colors.textSecondary,
    textTransform: "uppercase",
  },
  emptyBox: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing["2xl"],
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  rowIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.purple50,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontWeight: "700", color: colors.textPrimary, fontSize: fontSize.base },
  rowSubtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  rowActions: { flexDirection: "row", gap: spacing.xs },
});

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

function Field({ icon, label, disabled, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, focused && styles.inputRowFocused, disabled && styles.inputRowDisabled]}>
        <Icon name={icon} size={18} color={focused ? colors.primary600 : colors.gray400} />
        <TextInput
          style={styles.inputField}
          placeholderTextColor={colors.textMuted}
          editable={!disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...props}
        />
      </View>
    </View>
  );
}

export default function CardLimitModal({ card, onClose, onUpdate }) {
  const [limits, setLimits] = useState([]);
  const [newLimitMonth, setNewLimitMonth] = useState("");
  const [newLimitAmount, setNewLimitAmount] = useState("");
  const [editingMonth, setEditingMonth] = useState(null);

  useEffect(() => {
    if (card && card.limits) {
      setLimits(card.limits);
    }
  }, [card]);

  const handleEditLimit = (limit) => {
    if (editingMonth === limit.month) return;
    setNewLimitMonth(limit.month);
    setNewLimitAmount(limit.amount.toString());
    setEditingMonth(limit.month);
  };

  const handleCancelEdit = () => {
    setNewLimitMonth("");
    setNewLimitAmount("");
    setEditingMonth(null);
  };

  const handleAddLimit = () => {
    if (newLimitMonth && newLimitAmount) {
      const limitExists = limits.find((l) => l.month === newLimitMonth);
      if (limitExists && editingMonth === newLimitMonth) {
        setLimits(limits.map((l) => (l.month === newLimitMonth ? { ...l, amount: Number(newLimitAmount) } : l)));
      } else if (limitExists && editingMonth !== newLimitMonth) {
        Alert.alert(
          "Limit already exists",
          `A limit already exists for ${formatMonthLabel(newLimitMonth)}. Please edit the existing limit instead.`
        );
        return;
      } else {
        setLimits([...limits, { month: newLimitMonth, amount: Number(newLimitAmount) }]);
      }
      handleCancelEdit();
    }
  };

  const handleDeleteLimit = (month) => {
    if (editingMonth === month) handleCancelEdit();
    setLimits(limits.filter((l) => l.month !== month));
  };

  const handleSave = async () => {
    try {
      await updateDoc(doc(db, "cards", card.id), { limits });
      onUpdate({ ...card, limits });
      onClose();
    } catch (err) {
      console.error("Failed to update limits", err);
      Alert.alert("Error", "Failed to save limits. Please try again.");
    }
  };

  const monthValid = MONTH_RE.test(newLimitMonth);
  const canAdd = monthValid && newLimitAmount;

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Monthly Spending Limits"
      maxHeightPct="90%"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Save Limits" variant="danger" icon="checkmark-circle-outline" onPress={handleSave} />
          </View>
        </>
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.formBox}>
          <View style={styles.formBoxHeader}>
            <View style={styles.formBoxIcon}>
              <Icon name={editingMonth ? "create-outline" : "add-circle-outline"} size={16} color={colors.red600} />
            </View>
            <Text style={styles.formTitle}>
              {editingMonth ? `Edit Limit for ${formatMonthLabel(editingMonth)}` : "Add New Limit"}
            </Text>
          </View>

          <Field
            icon="calendar-outline"
            label="Month (YYYY-MM)"
            placeholder="2025-01"
            value={newLimitMonth}
            onChangeText={setNewLimitMonth}
            disabled={editingMonth !== null}
          />

          <Field
            icon="cash-outline"
            label="Limit Amount (₼)"
            keyboardType="decimal-pad"
            placeholder="50.00"
            value={newLimitAmount}
            onChangeText={setNewLimitAmount}
          />

          <View style={styles.formActions}>
            {editingMonth && (
              <View style={{ flex: 1 }}>
                <Button label="Cancel" variant="secondary" size="sm" onPress={handleCancelEdit} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Button
                label={editingMonth ? "Update Limit" : "Add Limit"}
                variant="danger"
                size="sm"
                disabled={!canAdd}
                onPress={handleAddLimit}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Current Limits</Text>
        {limits.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="speedometer-outline" size={28} color={colors.gray300} />
            <Text style={styles.emptyText}>No limits set</Text>
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {limits.map((limit) => (
              <View key={limit.month} style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Icon name="speedometer-outline" size={18} color={colors.red600} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{formatMonthLabel(limit.month)}</Text>
                  <Text style={styles.rowSubtitle}>Limit: {limit.amount.toFixed(2)} ₼</Text>
                </View>
                <View style={styles.rowActions}>
                  <IconButton name="create-outline" size={18} color={colors.blue600} onPress={() => handleEditLimit(limit)} />
                  <IconButton name="trash-outline" size={18} color={colors.red600} onPress={() => handleDeleteLimit(limit.month)} />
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
    borderColor: colors.primary500,
    backgroundColor: colors.primary50,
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
    backgroundColor: colors.red50,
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
    backgroundColor: colors.red50,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontWeight: "700", color: colors.textPrimary, fontSize: fontSize.base },
  rowSubtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  rowActions: { flexDirection: "row", gap: spacing.xs },
});

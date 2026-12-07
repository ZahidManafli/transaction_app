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
        <Icon name={icon} size={18} color={focused ? colors.blue600 : colors.gray400} />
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

export default function CardPlanModal({ card, onClose, onUpdate }) {
  const [plans, setPlans] = useState([]);
  const [newPlanMonth, setNewPlanMonth] = useState("");
  const [newPlanAmount, setNewPlanAmount] = useState("");
  const [editingMonth, setEditingMonth] = useState(null);

  useEffect(() => {
    if (card && card.plans) {
      setPlans(card.plans);
    }
  }, [card]);

  const handleEditPlan = (plan) => {
    if (editingMonth === plan.month) return;
    setNewPlanMonth(plan.month);
    setNewPlanAmount(plan.amount.toString());
    setEditingMonth(plan.month);
  };

  const handleCancelEdit = () => {
    setNewPlanMonth("");
    setNewPlanAmount("");
    setEditingMonth(null);
  };

  const handleAddPlan = () => {
    if (newPlanMonth && newPlanAmount) {
      const planExists = plans.find((p) => p.month === newPlanMonth);
      if (planExists && editingMonth === newPlanMonth) {
        setPlans(plans.map((p) => (p.month === newPlanMonth ? { ...p, amount: Number(newPlanAmount) } : p)));
      } else if (planExists && editingMonth !== newPlanMonth) {
        Alert.alert(
          "Plan already exists",
          `A plan already exists for ${formatMonthLabel(newPlanMonth)}. Please edit the existing plan instead.`
        );
        return;
      } else {
        setPlans([...plans, { month: newPlanMonth, amount: Number(newPlanAmount) }]);
      }
      handleCancelEdit();
    }
  };

  const handleDeletePlan = (month) => {
    if (editingMonth === month) handleCancelEdit();
    setPlans(plans.filter((p) => p.month !== month));
  };

  const handleSave = async () => {
    try {
      await updateDoc(doc(db, "cards", card.id), { plans });
      onUpdate({ ...card, plans });
      onClose();
    } catch (err) {
      console.error("Failed to update plans", err);
      Alert.alert("Error", "Failed to save plans. Please try again.");
    }
  };

  const monthValid = MONTH_RE.test(newPlanMonth);
  const canAdd = monthValid && newPlanAmount;

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Monthly Balance Plans"
      maxHeightPct="90%"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Save Plans"
              variant="primary"
              icon="checkmark-circle-outline"
              style={{ backgroundColor: colors.blue600 }}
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
              <Icon name={editingMonth ? "create-outline" : "add-circle-outline"} size={16} color={colors.blue600} />
            </View>
            <Text style={styles.formTitle}>
              {editingMonth ? `Edit Plan for ${formatMonthLabel(editingMonth)}` : "Add New Plan"}
            </Text>
          </View>

          <Field
            icon="calendar-outline"
            label="Month (YYYY-MM)"
            placeholder="2025-01"
            value={newPlanMonth}
            onChangeText={setNewPlanMonth}
            disabled={editingMonth !== null}
          />

          <Field
            icon="cash-outline"
            label="Minimum Balance (₼)"
            keyboardType="decimal-pad"
            placeholder="1000.00"
            value={newPlanAmount}
            onChangeText={setNewPlanAmount}
          />

          <View style={styles.formActions}>
            {editingMonth && (
              <View style={{ flex: 1 }}>
                <Button label="Cancel" variant="secondary" size="sm" onPress={handleCancelEdit} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Button
                label={editingMonth ? "Update Plan" : "Add Plan"}
                variant="primary"
                size="sm"
                style={{ backgroundColor: colors.blue600 }}
                disabled={!canAdd}
                onPress={handleAddPlan}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Current Plans</Text>
        {plans.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="trending-up-outline" size={28} color={colors.gray300} />
            <Text style={styles.emptyText}>No plans set</Text>
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {plans.map((plan) => (
              <View key={plan.month} style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Icon name="trending-up-outline" size={18} color={colors.blue600} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{formatMonthLabel(plan.month)}</Text>
                  <Text style={styles.rowSubtitle}>Minimum Balance: {plan.amount.toFixed(2)} ₼</Text>
                </View>
                <View style={styles.rowActions}>
                  <IconButton name="create-outline" size={18} color={colors.blue600} onPress={() => handleEditPlan(plan)} />
                  <IconButton name="trash-outline" size={18} color={colors.red600} onPress={() => handleDeletePlan(plan.month)} />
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
    borderColor: colors.blue500,
    backgroundColor: colors.blue50,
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
    backgroundColor: colors.blue50,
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
    backgroundColor: colors.blue50,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontWeight: "700", color: colors.textPrimary, fontSize: fontSize.base },
  rowSubtitle: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  rowActions: { flexDirection: "row", gap: spacing.xs },
});

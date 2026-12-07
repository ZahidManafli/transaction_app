import { useState, useEffect } from "react";
import { View, Text, TextInput, Pressable, FlatList, Alert, ScrollView, StyleSheet } from "react-native";
import { db } from "../firebase/client";
import { doc, updateDoc } from "firebase/firestore";
import Icon from "./ui/Icon";
import Button, { IconButton } from "./ui/Button";
import Sheet from "./ui/Sheet";
import { colors, spacing, radius, fontSize, type, ripple } from "../styles/theme";

const MONTH_RE = /^\d{4}-\d{2}$/;

const CATEGORIES = ["Markets", "Transfers", "Parking", "Salary", "Kredit", "Enjoyment", "Other"];
const CATEGORY_ICONS = {
  Markets: "cart-outline",
  Transfers: "swap-horizontal-outline",
  Parking: "car-outline",
  Salary: "briefcase-outline",
  Kredit: "card-outline",
  Enjoyment: "happy-outline",
  Other: "ellipsis-horizontal-outline",
};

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

function CategoryField({ label, value, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={({ pressed }) => [
          styles.inputRow,
          styles.selectRow,
          disabled && styles.inputRowDisabled,
          pressed && !disabled && styles.selectRowPressed,
        ]}
        android_ripple={disabled ? undefined : ripple()}
        onPress={() => !disabled && setOpen(true)}
      >
        <Icon name={CATEGORY_ICONS[value]} size={18} color={colors.gray400} />
        <Text style={styles.selectValueText}>{value}</Text>
        {!disabled && <Icon name="chevron-down" size={18} color={colors.gray400} />}
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)} title={label} maxHeightPct="70%">
        <FlatList
          data={CATEGORIES}
          keyExtractor={(item) => item}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [
                styles.option,
                item === value && styles.optionSelected,
                pressed && styles.optionPressed,
              ]}
              android_ripple={ripple()}
              onPress={() => {
                onChange(item);
                setOpen(false);
              }}
            >
              <View style={[styles.optionIconWrap, item === value && styles.optionIconWrapSelected]}>
                <Icon name={CATEGORY_ICONS[item]} size={16} color={item === value ? colors.primary600 : colors.gray400} />
              </View>
              <Text style={[styles.optionText, item === value && styles.optionTextSelected]}>{item}</Text>
              {item === value && <Icon name="checkmark-circle" size={20} color={colors.primary600} />}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

export default function CardCategoryLimitModal({ card, onClose, onUpdate }) {
  const [limits, setLimits] = useState([]);
  const [newMonth, setNewMonth] = useState("");
  const [newCategory, setNewCategory] = useState("Markets");
  const [newAmount, setNewAmount] = useState("");
  const [editingKey, setEditingKey] = useState(null); // `${month}__${category}` while editing

  useEffect(() => {
    if (card && card.categoryLimits) {
      setLimits(card.categoryLimits);
    }
  }, [card]);

  const keyFor = (l) => `${l.month}__${l.category}`;

  const handleEdit = (limit) => {
    const key = keyFor(limit);
    if (editingKey === key) return;
    setNewMonth(limit.month);
    setNewCategory(limit.category);
    setNewAmount(limit.amount.toString());
    setEditingKey(key);
  };

  const handleCancelEdit = () => {
    setNewMonth("");
    setNewCategory("Markets");
    setNewAmount("");
    setEditingKey(null);
  };

  const handleAdd = () => {
    if (!newMonth || !newAmount) return;
    const candidateKey = `${newMonth}__${newCategory}`;
    const exists = limits.find((l) => keyFor(l) === candidateKey);

    if (exists && editingKey === candidateKey) {
      setLimits(limits.map((l) => (keyFor(l) === candidateKey ? { ...l, amount: Number(newAmount) } : l)));
    } else if (exists && editingKey !== candidateKey) {
      Alert.alert(
        "Limit already exists",
        `A "${newCategory}" limit already exists for ${formatMonthLabel(newMonth)}. Please edit the existing limit instead.`
      );
      return;
    } else {
      setLimits([...limits, { month: newMonth, category: newCategory, amount: Number(newAmount) }]);
    }
    handleCancelEdit();
  };

  const handleDelete = (limit) => {
    const key = keyFor(limit);
    if (editingKey === key) handleCancelEdit();
    setLimits(limits.filter((l) => keyFor(l) !== key));
  };

  const handleSave = async () => {
    try {
      await updateDoc(doc(db, "cards", card.id), { categoryLimits: limits });
      onUpdate({ ...card, categoryLimits: limits });
      onClose();
    } catch (err) {
      console.error("Failed to update category limits", err);
      Alert.alert("Error", "Failed to save category limits. Please try again.");
    }
  };

  const monthValid = MONTH_RE.test(newMonth);
  const canAdd = monthValid && newAmount;

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Category Budget Limits"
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
              <Icon name={editingKey ? "create-outline" : "add-circle-outline"} size={16} color={colors.red600} />
            </View>
            <Text style={styles.formTitle}>
              {editingKey ? `Edit "${newCategory}" Limit for ${formatMonthLabel(newMonth)}` : "Add New Category Limit"}
            </Text>
          </View>

          <Field
            icon="calendar-outline"
            label="Month (YYYY-MM)"
            placeholder="2025-01"
            value={newMonth}
            onChangeText={setNewMonth}
            disabled={editingKey !== null}
          />

          <CategoryField label="Category" value={newCategory} disabled={editingKey !== null} onChange={setNewCategory} />

          <Field
            icon="cash-outline"
            label="Limit Amount (₼)"
            keyboardType="decimal-pad"
            placeholder="50.00"
            value={newAmount}
            onChangeText={setNewAmount}
          />

          <View style={styles.formActions}>
            {editingKey && (
              <View style={{ flex: 1 }}>
                <Button label="Cancel" variant="secondary" size="sm" onPress={handleCancelEdit} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Button
                label={editingKey ? "Update Limit" : "Add Limit"}
                variant="danger"
                size="sm"
                disabled={!canAdd}
                onPress={handleAdd}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Current Category Limits</Text>
        {limits.length === 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="pie-chart-outline" size={28} color={colors.gray300} />
            <Text style={styles.emptyText}>No category limits set</Text>
          </View>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {limits.map((limit) => (
              <View key={keyFor(limit)} style={styles.row}>
                <View style={styles.rowIconWrap}>
                  <Icon name={CATEGORY_ICONS[limit.category] || "pricetag-outline"} size={18} color={colors.red600} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {limit.category} · {formatMonthLabel(limit.month)}
                  </Text>
                  <Text style={styles.rowSubtitle}>Limit: {limit.amount.toFixed(2)} ₼</Text>
                </View>
                <View style={styles.rowActions}>
                  <IconButton name="create-outline" size={18} color={colors.blue600} onPress={() => handleEdit(limit)} />
                  <IconButton name="trash-outline" size={18} color={colors.red600} onPress={() => handleDelete(limit)} />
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
  selectRow: {
    paddingVertical: spacing.md,
  },
  selectRowPressed: {
    backgroundColor: colors.gray50,
  },
  selectValueText: {
    flex: 1,
    fontSize: fontSize.base,
    color: colors.textPrimary,
    fontWeight: "500",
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
    flex: 1,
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
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  optionSelected: { backgroundColor: colors.primary50 },
  optionPressed: { backgroundColor: colors.gray50 },
  optionIconWrap: {
    width: 32,
    height: 32,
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

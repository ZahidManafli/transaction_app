import { useState } from "react";
import { View, Text, TextInput, Pressable, FlatList, ScrollView, StyleSheet, Switch } from "react-native";
import Icon from "./ui/Icon";
import Button from "./ui/Button";
import Sheet from "./ui/Sheet";
import { colors, spacing, radius, fontSize, type, ripple } from "../styles/theme";

const RECURRENCE_INTERVALS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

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
const TYPES = [
  { value: "cost", label: "Cost (Spending)" },
  { value: "revenue", label: "Revenue" },
];

function Field({ icon, label, hint, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputRow, focused && styles.inputRowFocused]}>
        <Icon name={icon} size={18} color={focused ? colors.primary600 : colors.gray400} />
        <TextInput
          style={styles.inputField}
          placeholderTextColor={colors.textMuted}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...props}
        />
      </View>
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

function SelectField({ icon, label, value, displayValue, options, iconFor, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={({ pressed }) => [styles.inputRow, styles.selectRow, pressed && styles.selectRowPressed]}
        android_ripple={ripple()}
        onPress={() => setOpen(true)}
      >
        <Icon name={icon} size={18} color={colors.gray400} />
        <Text style={styles.selectValueText} numberOfLines={1}>
          {displayValue}
        </Text>
        <Icon name="chevron-down" size={18} color={colors.gray400} />
      </Pressable>

      <Sheet visible={open} onClose={() => setOpen(false)} title={label} maxHeightPct="70%">
        <FlatList
          data={options}
          keyExtractor={(item) => item.value}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          renderItem={({ item }) => (
            <Pressable
              style={({ pressed }) => [
                styles.option,
                item.value === value && styles.optionSelected,
                pressed && styles.optionPressed,
              ]}
              android_ripple={ripple()}
              onPress={() => {
                onChange(item.value);
                setOpen(false);
              }}
            >
              <View style={[styles.optionIconWrap, item.value === value && styles.optionIconWrapSelected]}>
                <Icon
                  name={iconFor ? iconFor(item) : icon}
                  size={16}
                  color={item.value === value ? colors.primary600 : colors.gray400}
                />
              </View>
              <Text style={[styles.optionText, item.value === value && styles.optionTextSelected]}>
                {item.label}
              </Text>
              {item.value === value && <Icon name="checkmark-circle" size={20} color={colors.primary600} />}
            </Pressable>
          )}
        />
      </Sheet>
    </View>
  );
}

export default function AddTransactionModal({ onClose, onSubmit, cards, defaultCardId }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [type, setType] = useState("cost");
  const [category, setCategory] = useState("Markets");
  const [cardId, setCardId] = useState(defaultCardId);

  const now = new Date();
  const defaultDate = now.toISOString().split("T")[0]; // YYYY-MM-DD
  const defaultTime = now.toTimeString().slice(0, 5); // HH:MM

  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);

  const [recurring, setRecurring] = useState(false);
  const [recurrenceInterval, setRecurrenceInterval] = useState("monthly");
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");

  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const timeValid = /^\d{2}:\d{2}$/.test(time);
  const endDateValid = !recurrenceEndDate || /^\d{4}-\d{2}-\d{2}$/.test(recurrenceEndDate);
  const isValid = title && amount && cardId && dateValid && timeValid && (!recurring || endDateValid);

  const handleSubmit = () => {
    if (!isValid) return;

    const [year, month, day] = date.split("-").map(Number);
    const [hours, minutes] = time.split(":").map(Number);
    const dateTime = new Date(year, month - 1, day, hours, minutes, 0, 0);

    onSubmit({
      cardId,
      title,
      type,
      category,
      amount: Number(amount),
      date: dateTime.toISOString(),
      recurring,
      recurrenceInterval: recurring ? recurrenceInterval : null,
      recurrenceEndDate: recurring && recurrenceEndDate ? new Date(recurrenceEndDate).toISOString() : null,
      recurrenceId: recurring ? `${cardId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` : null,
    });
    setTitle("");
    setAmount("");
    setType("cost");
    setCategory("Markets");
    setDate(defaultDate);
    setTime(defaultTime);
    setRecurring(false);
    setRecurrenceInterval("monthly");
    setRecurrenceEndDate("");
    onClose();
  };

  const cardOptions = cards.map((c) => ({ value: c.id, label: c.cardNumber }));
  const selectedCardLabel = cards.find((c) => c.id === cardId)?.cardNumber || "Select a card";

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Add Transaction"
      maxHeightPct="92%"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Add Transaction"
              variant="primary"
              icon="add-circle-outline"
              disabled={!isValid}
              onPress={handleSubmit}
            />
          </View>
        </>
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <SelectField
          icon="card-outline"
          label="Card"
          value={cardId}
          displayValue={selectedCardLabel}
          options={cardOptions}
          iconFor={() => "card-outline"}
          onChange={setCardId}
        />

        <Field
          icon="pricetag-outline"
          label="Title / Merchant Name"
          placeholder="e.g., ERZAQ MAGAZASI"
          value={title}
          onChangeText={setTitle}
        />

        <Field
          icon="cash-outline"
          label="Amount"
          keyboardType="decimal-pad"
          placeholder="0.00"
          value={amount}
          onChangeText={setAmount}
        />

        <View style={styles.field}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.segmented}>
            {TYPES.map((t) => (
              <Pressable
                key={t.value}
                style={[styles.segment, type === t.value && styles.segmentActive]}
                onPress={() => setType(t.value)}
              >
                <Icon
                  name={t.value === "cost" ? "arrow-down-circle-outline" : "arrow-up-circle-outline"}
                  size={16}
                  color={type === t.value ? colors.primary600 : colors.textSecondary}
                />
                <Text style={[styles.segmentText, type === t.value && styles.segmentTextActive]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <SelectField
          icon={CATEGORY_ICONS[category]}
          label="Category"
          value={category}
          displayValue={category}
          options={CATEGORIES.map((c) => ({ value: c, label: c }))}
          iconFor={(item) => CATEGORY_ICONS[item.value]}
          onChange={setCategory}
        />

        <Field
          icon="calendar-outline"
          label="Date (YYYY-MM-DD)"
          placeholder="2025-01-15"
          value={date}
          onChangeText={setDate}
          hint={!dateValid && !!date ? "Use format YYYY-MM-DD" : null}
        />

        <Field
          icon="time-outline"
          label="Time (HH:MM)"
          placeholder="14:30"
          value={time}
          onChangeText={setTime}
          hint={!timeValid && !!time ? "Use format HH:MM" : null}
        />

        <View style={styles.recurringRow}>
          <View style={styles.recurringRowLeft}>
            <Icon name="repeat-outline" size={18} color={recurring ? colors.primary600 : colors.gray400} />
            <Text style={styles.recurringLabel}>Recurring transaction</Text>
          </View>
          <Switch
            value={recurring}
            onValueChange={setRecurring}
            trackColor={{ false: colors.gray200, true: colors.primary200 }}
            thumbColor={recurring ? colors.primary600 : colors.gray50}
          />
        </View>

        {recurring && (
          <>
            <SelectField
              icon="repeat-outline"
              label="Repeat every"
              value={recurrenceInterval}
              displayValue={RECURRENCE_INTERVALS.find((o) => o.value === recurrenceInterval)?.label}
              options={RECURRENCE_INTERVALS}
              iconFor={() => "repeat-outline"}
              onChange={setRecurrenceInterval}
            />

            <Field
              icon="calendar-outline"
              label="End date (optional)"
              placeholder="Leave blank to repeat indefinitely"
              value={recurrenceEndDate}
              onChangeText={setRecurrenceEndDate}
              hint={!endDateValid ? "Use format YYYY-MM-DD" : null}
            />
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.xl, gap: spacing.lg },
  field: { gap: spacing.xs },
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
  hint: {
    fontSize: fontSize.xs,
    color: colors.red500,
  },
  segmented: {
    flexDirection: "row",
    backgroundColor: colors.gray100,
    borderRadius: radius.lg,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  segmentActive: {
    backgroundColor: colors.surface,
  },
  segmentText: {
    ...type.bodyMedium,
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.primary600,
  },
  recurringRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  recurringRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  recurringLabel: {
    ...type.bodyMedium,
    color: colors.textPrimary,
  },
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

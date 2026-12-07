import { useState } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import Icon from "./ui/Icon";
import Button from "./ui/Button";
import Sheet from "./ui/Sheet";
import { colors, spacing, radius, fontSize, type } from "../styles/theme";

function Field({ icon, label, hint, hintColor, ...props }) {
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
      {!!hint && <Text style={[styles.hint, hintColor && { color: hintColor }]}>{hint}</Text>}
    </View>
  );
}

export default function AddCardModal({ onClose, onSubmit }) {
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");

  const handleNumberChange = (text) => {
    const value = text.replace(/\s/g, "").replace(/\D/g, "");
    if (value.length <= 16) {
      const formatted = value.replace(/(.{4})/g, "$1 ").trim();
      setNumber(formatted);
    }
  };

  const cardNumberOnly = number.replace(/\s/g, "");
  const isValid = cardNumberOnly.length === 16 && amount;

  const handleSubmit = () => {
    if (isValid) {
      onSubmit({
        cardNumber: number,
        amount: Number(amount),
        limits: [],
      });
      setNumber("");
      setAmount("");
      onClose();
    }
  };

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Add New Card"
      footer={
        <>
          <View style={{ flex: 1 }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label="Add Card" variant="primary" icon="add-circle-outline" disabled={!isValid} onPress={handleSubmit} />
          </View>
        </>
      }
    >
      <View style={styles.body}>
        <Field
          icon="card-outline"
          label="Card Number (16 digits)"
          keyboardType="number-pad"
          maxLength={19}
          placeholder="1234 5678 9012 3456"
          value={number}
          onChangeText={handleNumberChange}
          hint={cardNumberOnly.length > 0 && cardNumberOnly.length < 16 ? `${16 - cardNumberOnly.length} digits remaining` : null}
          hintColor={colors.red500}
        />

        <Field
          icon="cash-outline"
          label="Existing Balance"
          keyboardType="decimal-pad"
          placeholder="0.00"
          value={amount}
          onChangeText={setAmount}
        />
      </View>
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
  hint: {
    fontSize: fontSize.xs,
    color: colors.red500,
  },
});

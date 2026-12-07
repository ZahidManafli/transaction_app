import { useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { signUpWithProfile, signIn } from "../firebase/authHelpers";
import Icon from "./ui/Icon";
import Button from "./ui/Button";
import { colors, spacing, radius, fontSize, type, shadow } from "../styles/theme";

function Field({ icon, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && styles.fieldFocused]}>
      <Icon name={icon} size={18} color={focused ? colors.primary600 : colors.gray400} />
      <TextInput
        style={styles.fieldInput}
        placeholderTextColor={colors.textMuted}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        {...props}
      />
    </View>
  );
}

export default function AuthPanel() {
  const [mode, setMode] = useState("signup"); // "signup" | "signin"
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const disabled =
    loading || !email || !password || (mode === "signup" && (!name || !surname));

  const handle = async () => {
    setLoading(true);
    setMessage("");
    const result =
      mode === "signup"
        ? await signUpWithProfile(name, surname, email, password)
        : await signIn(email, password);
    const { user, error } = result;
    if (error) {
      setMessage(error.message || "Authentication failed");
    } else if (user) {
      if (mode === "signup") {
        setMessage(`Signed up as ${user.email}. Please sign in.`);
        setMode("signin");
        setEmail("");
        setPassword("");
        setName("");
        setSurname("");
      } else {
        setMessage(`Signed in as ${user.email}`);
      }
    }
    setLoading(false);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.tabs}>
        <Pressable
          style={[styles.tab, mode === "signup" && styles.tabActive]}
          onPress={() => setMode("signup")}
        >
          <Text style={[styles.tabText, mode === "signup" && styles.tabTextActive]}>Create Account</Text>
        </Pressable>
        <Pressable
          style={[styles.tab, mode === "signin" && styles.tabActive]}
          onPress={() => setMode("signin")}
        >
          <Text style={[styles.tabText, mode === "signin" && styles.tabTextActive]}>Sign In</Text>
        </Pressable>
      </View>

      <View style={styles.fields}>
        {mode === "signup" && (
          <>
            <Field icon="person-outline" placeholder="Name" value={name} onChangeText={setName} />
            <Field icon="person-outline" placeholder="Surname" value={surname} onChangeText={setSurname} />
          </>
        )}
        <Field
          icon="mail-outline"
          placeholder="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <Field
          icon="lock-closed-outline"
          placeholder="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <View style={{ marginTop: spacing.sm }}>
          <Button
            label={mode === "signup" ? "Sign Up" : "Sign In"}
            onPress={handle}
            disabled={disabled}
            loading={loading}
            variant="primary"
            size="lg"
          />
        </View>

        {!!message && (
          <View style={styles.messageBox}>
            <Icon name="information-circle-outline" size={16} color={colors.gray600} />
            <Text style={styles.messageText}>{message}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    ...shadow.sm,
  },
  tabs: {
    flexDirection: "row",
    backgroundColor: colors.gray100,
    borderRadius: radius.lg,
    padding: 4,
    marginBottom: spacing.lg,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    alignItems: "center",
  },
  tabActive: {
    backgroundColor: colors.surface,
    ...shadow.xs,
  },
  tabText: {
    ...type.bodyMedium,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.primary600,
  },
  fields: {
    gap: spacing.md,
  },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
  },
  fieldFocused: {
    borderColor: colors.primary500,
    backgroundColor: colors.primary50,
  },
  fieldInput: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: fontSize.base,
    color: colors.textPrimary,
  },
  messageBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs,
    backgroundColor: colors.gray50,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  messageText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.gray700,
  },
});

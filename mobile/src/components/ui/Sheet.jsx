import { View, Text, Modal, Pressable, StyleSheet } from "react-native";
import { IconButton } from "./Button";
import { colors, spacing, common } from "../../styles/theme";

// A native-feeling bottom sheet: RN's Modal already slides up from the
// bottom by default (animationType="slide"), so this just gives it the
// rounded-top-corners / drag-handle / header chrome of a real bottom sheet,
// without pulling in react-native-reanimated or gesture-handler.
export default function Sheet({ visible, onClose, title, children, footer, maxHeightPct }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={common.modalOverlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[common.modalCard, maxHeightPct ? { maxHeight: maxHeightPct } : null]}>
          <View style={common.dragHandle} />
          {!!title && (
            <View style={common.modalHeader}>
              <Text style={styles.title}>{title}</Text>
              <IconButton name="close" onPress={onClose} background={colors.gray100} />
            </View>
          )}
          {children}
          {!!footer && <View style={common.modalFooter}>{footer}</View>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.textPrimary,
  },
});

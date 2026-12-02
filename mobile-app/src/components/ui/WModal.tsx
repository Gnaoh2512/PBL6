// Port of web components/common/Modal.jsx — on mobile it is a bottom sheet (mobile.css section 6).
import React from 'react';
import { View, Modal, Pressable, ScrollView, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../common/AppText';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

export default function WModal({ isOpen, onClose, title, subtitle, icon, accent, headerExtra, children, footer }: {
  isOpen: boolean; onClose: () => void; title: string; subtitle?: string; icon?: keyof typeof Ionicons.glyphMap; accent?: string;
  headerExtra?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const rich = !!(icon || subtitle || accent || headerExtra);
  const tint = accent || COLORS.primary;
  return (
    <Modal visible={isOpen} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[s.sheet, rich && { borderTopWidth: 4, borderTopColor: tint }]}>
          <View style={[s.header, rich && s.headerRich]}>
            {icon ? <View style={[s.icon, { backgroundColor: tint + '24' }]}><Ionicons name={icon} size={20} color={tint} /></View> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText numberOfLines={2} style={s.title}>{title}</AppText>
              {!!subtitle && <AppText style={s.subtitle}>{subtitle}</AppText>}
            </View>
            {headerExtra ? <View style={{ flexDirection: 'row', gap: 6 }}>{headerExtra}</View> : null}
            <TouchableOpacity onPress={onClose} accessibilityLabel="Đóng" style={rich ? s.closeRich : s.close}>
              <Ionicons name="close" size={18} color={COLORS.textLight} />
            </TouchableOpacity>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={[s.body, rich && { backgroundColor: COLORS.background }]} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={[s.footer, { paddingBottom: 12 + insets.bottom }]}>{footer}</View> : <View style={{ height: insets.bottom }} />}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** footer button (flex: 1 1 calc(50% - 6px)) */
export const FooterBtn = ({ children }: { children: React.ReactNode }) => <View style={{ flexGrow: 1, flexBasis: '45%' }}>{children}</View>;

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,38,45,0.5)' },
  sheet: { maxHeight: '92%', backgroundColor: COLORS.surface, borderTopLeftRadius: RADIUS.lg, borderTopRightRadius: RADIUS.lg, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: COLORS.borderLight },
  headerRich: { backgroundColor: COLORS.primarySubtle, paddingRight: 14, paddingBottom: 12 },
  icon: { width: 44, height: 44, borderRadius: RADIUS.md, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: FONTS.family.headingSemiBold, fontSize: FONTS.sizes.lg, lineHeight: 22, color: COLORS.text },
  subtitle: { marginTop: 2, fontSize: 13, color: COLORS.textLight },
  close: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  closeRich: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface, borderWidth: 1, borderColor: COLORS.border },
  body: { padding: 16 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingTop: 12, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: COLORS.borderLight, backgroundColor: COLORS.background },
});

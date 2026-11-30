// Floating launcher of the web AssistantWidget (hidden for staff/admin like the web).
import React from 'react';
import { TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../../store/useAuthStore';
import { portalTypeForRole } from '../../utils/roles';

export default function AssistantFab({ bottom = 16 }: { bottom?: number }) {
  const nav = useNavigation<any>();
  const user = useAuthStore((st) => st.user);
  if (user && portalTypeForRole(user.role) !== 'guest') return null;
  return (
    <TouchableOpacity style={[s.fab, { bottom }]} activeOpacity={0.85} onPress={() => nav.navigate('Chat')} accessibilityLabel="Trợ lý">
      <Ionicons name="chatbubble-ellipses" size={26} color="#1b5e6b" />
    </TouchableOpacity>
  );
}
const s = StyleSheet.create({
  fab: { position: 'absolute', right: 16, width: 56, height: 56, borderRadius: 28, backgroundColor: '#8fd3dd', alignItems: 'center', justifyContent: 'center', elevation: 8, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, zIndex: 50 },
});

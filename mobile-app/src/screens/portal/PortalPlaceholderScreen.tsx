// Shown for portal pages whose web screen has not been ported to the app yet.
import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { BootstrapIcon } from '../../components/ui/BootstrapIcon';
import { AppText } from '../../components/common/AppText';
import PortalHeader from '../../components/layout/PortalHeader';
import { WCard } from '../../components/ui/WebUI';
import { linkForRoute } from '../../navigation/portalConfig';
import { COLORS, FONTS } from '../../utils/constants';

export default function PortalPlaceholderScreen() {
  const route = useRoute<any>();
  const link = linkForRoute(route.name);
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.background }}>
      <PortalHeader />
      <ScrollView contentContainerStyle={s.page}>
        <AppText style={s.h2}>{link?.label || route.name}</AppText>
        <WCard style={s.card}>
          <BootstrapIcon name={link?.icon || 'tools'} size={44} color={COLORS.textMuted} style={{ opacity: 0.4, marginBottom: 14 }} />
          <AppText style={s.msg}>Trang này đang được chuyển sang ứng dụng di động và sẽ sớm khả dụng.</AppText>
        </WCard>
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  page: { paddingTop: 18, paddingHorizontal: 14, paddingBottom: 28 },
  h2: { fontFamily: FONTS.family.heading, fontSize: 24, color: COLORS.text, marginBottom: 16 },
  card: { paddingVertical: 48, paddingHorizontal: 24, alignItems: 'center' },
  msg: { color: COLORS.textMuted, textAlign: 'center' },
});

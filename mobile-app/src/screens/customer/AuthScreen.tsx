// Port of web LoginPage.jsx / RegisterPage.jsx (mobile view: visual panel hidden, brand on top of the card).
import React, { useState } from 'react';
import { View, ScrollView, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '../../components/common/AppText';
import { addToast } from '../../components/common/Toast';
import { useAuthStore } from '../../store/useAuthStore';
import { authService } from '../../services/authService';
import { PORTAL_HOME } from '../../navigation/portalConfig';
import { portalTypeForRole } from '../../utils/roles';
import { COLORS, FONTS, RADIUS } from '../../utils/constants';

const BORDER = '#d3e1e4';
const MUTED = '#6b7c80';
const ACCENT = '#8fd3dd';

function Field({ label, icon, required, children }: { label: string; icon: string; required?: boolean; children: (p: { style: any }) => React.ReactNode }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <AppText style={s.label}>{label.toUpperCase()}{required ? <AppText style={{ color: COLORS.error }}> *</AppText> : null}</AppText>
      <View>
        <Ionicons name={icon as any} size={15} color="#8a999c" style={s.leftIcon} />
        {children({ style: s.input })}
      </View>
    </View>
  );
}

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const setUser = useAuthStore((st) => st.setUser);
  const [mode, setMode] = useState<'login' | 'register'>(route.params?.mode === 'register' ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const isLogin = mode === 'login';

  const goHome = () => nav.navigate('CustomerTabs', { screen: 'Home' });
  const switchMode = (m: 'login' | 'register') => { setMode(m); setShowPassword(false); };

  const submitLogin = async () => {
    if (!username.trim() || !password) { addToast('Vui lòng nhập tên đăng nhập và mật khẩu', 'warning'); return; }
    setLoading(true);
    try {
      const user = await authService.login(username.trim(), password);
      setUser(user);
      addToast('Đăng nhập thành công! Đang chuyển hướng...', 'success');
      nav.navigate('CustomerTabs', { screen: PORTAL_HOME[portalTypeForRole(user?.role)] });
    } catch (e: any) { addToast(e?.response?.data?.message || e.message || 'Đăng nhập không thành công', 'error'); }
    finally { setLoading(false); }
  };
  const submitRegister = async () => {
    if (!username.trim() || !password || !fullName.trim()) { addToast('Vui lòng điền đầy đủ các thông tin bắt buộc (*)', 'warning'); return; }
    setLoading(true);
    try {
      await authService.register(username.trim(), password, fullName.trim(), email.trim(), phone.trim());
      addToast('Đăng ký tài khoản thành công! Vui lòng đăng nhập.', 'success');
      setPassword(''); switchMode('login');
    } catch (e: any) { addToast(e?.response?.data?.message || e.message || 'Lỗi đăng ký tài khoản', 'error'); }
    finally { setLoading(false); }
  };
  const submit = isLogin ? submitLogin : submitRegister;

  return (
    <View style={{ flex: 1, backgroundColor: '#f1f8fa' }}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: 84 + insets.top - 20, paddingHorizontal: 24, paddingBottom: 44 + insets.bottom }} keyboardShouldPersistTaps="handled">
          <TouchableOpacity onPress={goHome} style={[s.back, { top: 24 + insets.top }]} accessibilityLabel="Trang chủ">
            <Ionicons name="arrow-back" size={14} color={MUTED} /><AppText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={s.backText}>Trang chủ</AppText>
          </TouchableOpacity>

          <View style={{ width: '100%', maxWidth: isLogin ? 420 : 470, alignSelf: 'center' }}>
            <TouchableOpacity onPress={goHome} style={s.brand} activeOpacity={0.8}>
              <View style={s.mark}><Ionicons name="water" size={22} color={COLORS.primary} /></View>
              <AppText style={s.brandText}>AZURE BAY</AppText>
            </TouchableOpacity>

            <View style={{ marginBottom: 30 }}>
              <AppText style={s.h1}>{isLogin ? 'Đăng nhập' : 'Tạo tài khoản'}</AppText>
              <View style={s.rule} />
              <AppText style={s.sub}>{isLogin ? 'Truy cập hệ thống quản lý lưu trú Azure Bay' : 'Tích điểm và nhận ưu đãi độc quyền cho mỗi kỳ nghỉ tại Azure Bay'}</AppText>
            </View>

            <Field label={isLogin ? 'Tên đăng nhập' : 'Tên tài khoản (Username)'} icon="person-outline" required={!isLogin}>
              {({ style }) => <TextInput style={style} placeholder={isLogin ? 'Nhập username' : 'ví dụ: nguyenvana'} placeholderTextColor="#a3b1b4" value={username} onChangeText={setUsername} autoCapitalize="none" autoComplete="username" />}
            </Field>
            <Field label="Mật khẩu" icon="lock-closed-outline" required={!isLogin}>
              {({ style }) => (
                <>
                  <TextInput style={style} placeholder={isLogin ? '••••••••' : 'Tối thiểu 6 ký tự'} placeholderTextColor="#a3b1b4" value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoComplete={isLogin ? 'current-password' : 'new-password'} />
                  <TouchableOpacity onPress={() => setShowPassword((v) => !v)} accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} style={s.eye}><Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={17} color="#8a999c" /></TouchableOpacity>
                </>
              )}
            </Field>
            {!isLogin && (
              <>
                <Field label="Họ và tên đầy đủ" icon="id-card-outline" required>
                  {({ style }) => <TextInput style={style} placeholder="Nguyễn Văn A" placeholderTextColor="#a3b1b4" value={fullName} onChangeText={setFullName} autoComplete="name" />}
                </Field>
                <Field label="Số điện thoại" icon="call-outline">
                  {({ style }) => <TextInput style={style} placeholder="0912345678" placeholderTextColor="#a3b1b4" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />}
                </Field>
                <Field label="Email" icon="mail-outline">
                  {({ style }) => <TextInput style={style} placeholder="email@example.com" placeholderTextColor="#a3b1b4" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />}
                </Field>
              </>
            )}

            <TouchableOpacity onPress={submit} disabled={loading} activeOpacity={0.85} style={[s.submit, loading && { opacity: 0.75 }]}>
              {loading ? (<><ActivityIndicator size="small" color="#fff" /><AppText style={s.submitText}>{isLogin ? 'ĐANG XÁC THỰC...' : 'ĐANG XỬ LÝ...'}</AppText></>) : (<><AppText style={s.submitText}>{isLogin ? 'ĐĂNG NHẬP' : 'TẠO TÀI KHOẢN NGAY'}</AppText><Ionicons name="arrow-forward" size={15} color="#fff" /></>)}
            </TouchableOpacity>

            <View style={s.foot}>
              <AppText style={{ color: MUTED, fontSize: 13 }}>{isLogin ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
                <AppText onPress={() => switchMode(isLogin ? 'register' : 'login')} style={{ color: COLORS.primary, fontFamily: FONTS.family.bodySemiBold }}>{isLogin ? 'Đăng ký ngay' : 'Đăng nhập ngay'}</AppText>
              </AppText>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  back: { position: 'absolute', right: 24, zIndex: 5, flexDirection: 'row', alignItems: 'center', gap: 8 },
  backText: { color: MUTED, fontSize: 12, fontFamily: FONTS.family.bodySemiBold, letterSpacing: 0.72 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 26 },
  mark: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', shadowColor: COLORS.primaryDark, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  brandText: { fontSize: 13, letterSpacing: 2.86, fontFamily: FONTS.family.bodyBold, color: COLORS.primaryDark },
  h1: { color: COLORS.primaryDark, fontFamily: FONTS.family.heading, fontSize: 32, lineHeight: 35, letterSpacing: -0.64 },
  rule: { width: '100%', maxWidth: 56, height: 2, marginTop: 16, marginBottom: 14, backgroundColor: COLORS.primary },
  sub: { color: MUTED, fontSize: 14, lineHeight: 23 },
  label: { marginBottom: 8, color: '#51646a', fontSize: 11, fontFamily: FONTS.family.bodyBold, letterSpacing: 1.32 },
  leftIcon: { position: 'absolute', left: 15, top: 17, zIndex: 1 },
  input: { height: 50, paddingLeft: 43, paddingRight: 46, color: COLORS.text, backgroundColor: '#fff', borderWidth: 1, borderColor: BORDER, borderRadius: RADIUS.sm, fontSize: 14, fontFamily: FONTS.family.body },
  eye: { position: 'absolute', right: 6, top: 6, width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  submit: { height: 52, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: COLORS.primary, borderRadius: RADIUS.sm, shadowColor: '#19525f', shadowOpacity: 0.28, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  submitText: { color: '#fff', fontSize: 13, fontFamily: FONTS.family.bodySemiBold, letterSpacing: 1.3 },
  foot: { marginTop: 26, paddingTop: 22, borderTopWidth: 1, borderTopColor: 'rgba(25,82,95,0.12)', alignItems: 'center' },
});

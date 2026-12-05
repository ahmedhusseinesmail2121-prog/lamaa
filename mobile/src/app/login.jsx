import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyRound, Lock, Mail, Smartphone, User, X } from 'lucide-react-native';
import { Button, Chip, Field, Gradient, H2, IconButton, Notice, Row, Screen, Segmented, Txt } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useAuth, useToast } from '../context/app';
import { isPhone } from '../lib/format';
import { radius, shadow, useColors } from '../lib/theme';
import { PHOTOS } from '../lib/photos';
import { Image } from 'expo-image';

/** Sign-in by SMS/WhatsApp code stays hidden until a sending service is configured (EXPO_PUBLIC_OTP_ENABLED=true). */
const OTP_ENABLED = process.env.EXPO_PUBLIC_OTP_ENABLED === 'true';

/**
 * One-tap developer accounts from mobile/.env.development.local, so no password lives in the code.
 * Format: label|email|password entries separated by ";". Only in development builds.
 */
const DEV_ACCOUNTS = __DEV__
  ? (process.env.EXPO_PUBLIC_DEV_ACCOUNTS || '').split(';').map((x) => x.split('|').map((v) => v.trim())).filter((x) => x.length === 3 && x[1] && x[2])
  : [];

export default function Login() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { requestOtp, verifyOtp, login, register } = useAuth();
  const [mode, setMode] = useState(OTP_ENABLED ? 'phone' : 'email');
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const done = (user) => {
    toast.success(`أهلًا ${user.fullName.split(' ')[0]}`);
    if (user.role === 'Courier') router.replace('/courier');
    else if (router.canGoBack()) router.back(); else router.replace('/');
  };
  const run = async (fn) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } };
  const sendCode = () => run(async () => {
    if (!isPhone(phone)) { setError('اكتب رقم موبايل مصري صحيح'); return; }
    setInfo(await requestOtp(phone)); setStep('code');
  });
  const verify = () => run(async () => {
    if (code.trim().length < 4) { setError('اكتب الكود اللي وصلك'); return; }
    const r = await verifyOtp({ phone, code: code.trim(), fullName: name || null });
    if (r.needsName) { setStep('name'); return; }
    done(r.user);
  });
  const passwordLogin = () => run(async () => {
    if (!email.trim() || !password) { setError('اكتب البريد أو الموبايل وكلمة المرور'); return; }
    done(await login(email.trim(), password));
  });
  const signUp = () => run(async () => {
    if (name.trim().length < 2) { setError('اكتب اسمك'); return; }
    if (!email.includes('@')) { setError('اكتب بريد إلكتروني صحيح'); return; }
    if (phone && !isPhone(phone)) { setError('رقم الموبايل غير صحيح'); return; }
    if (password.length < 8) { setError('كلمة المرور 8 حروف على الأقل'); return; }
    done(await register({ fullName: name.trim(), email: email.trim(), password, phoneNumber: phone || null }));
  });
  const options = [...(OTP_ENABLED ? [{ value: 'phone', label: 'رقم الموبايل' }] : []), { value: 'email', label: 'دخول' }, { value: 'register', label: 'حساب جديد' }];
  const title = step === 'name' ? 'أهلًا بيك في لَمّة' : step === 'code' ? 'تأكيد الرقم' : mode === 'register' ? 'اعمل حساب' : 'سجّل دخولك';

  return <Screen padded={false} edges={[]}>
    <Gradient photo={PHOTOS.spread} style={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 64, alignItems: 'center', gap: 8 }}>
      <View style={{ alignSelf: 'stretch', alignItems: 'flex-end' }}>
        <IconButton icon={X} label="رجوع" color="#fff" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ backgroundColor: 'rgba(255,255,255,.2)', borderWidth: 0 }} />
      </View>
      <View style={[{ width: 84, height: 84, borderRadius: 28 }, shadow.lg]}><Image source={require('../../assets/icon.png')} style={{ width: 84, height: 84, borderRadius: 28 }} /></View>
      <Txt weight="bold" size={34} color="#fff" center style={{ marginTop: 6 }}>لَمّة</Txt>
      <Txt size={14} color="rgba(255,255,255,.9)" center>أكلك وطلباتك من محلات المنوفية</Txt>
    </Gradient>

    <View style={[{ marginHorizontal: 16, marginTop: -40, padding: 20, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }, shadow.lg]}>
      <H2 center>{title}</H2>
      <Txt muted center size={13.5} style={{ marginBottom: 20, marginTop: 4 }}>{step === 'name' ? 'اكتب اسمك عشان المحل والمندوب يعرفوك.' : 'عشان تطلب وتتابع طلباتك وتجمع نقاط.'}</Txt>
      {step === 'phone' && <View style={{ marginBottom: 20 }}><Segmented value={mode} onChange={(m) => { setMode(m); setError(''); }} options={options} /></View>}

      {mode === 'phone' && step === 'phone' && <>
        <Field icon={Smartphone} label="رقم الموبايل" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="01xxxxxxxxx" autoFocus />
        <Button block size="lg" title="ابعتلي كود" loading={busy} onPress={sendCode} />
      </>}
      {mode === 'phone' && step === 'code' && <>
        <Txt size={14} center style={{ marginBottom: 12 }}>بعتنا كود {info?.channel === 'WhatsApp' ? 'على واتساب' : info?.channel === 'Email' ? 'على بريدك' : 'في رسالة'} لـ {phone}</Txt>
        {!!info?.devCode && <Notice icon={KeyRound} style={{ marginBottom: 14 }}>بيئة التطوير: الكود هو {info.devCode}</Notice>}
        <Field label="الكود" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode" maxLength={6} autoFocus textAlign="center" inputStyle={{ fontSize: 26, letterSpacing: 10, fontWeight: '700' }} />
        <Button block size="lg" title="تأكيد" loading={busy} onPress={verify} />
        <Button title="غيّر الرقم" variant="soft" size="sm" style={{ alignSelf: 'center', marginTop: 14 }} onPress={() => { setStep('phone'); setCode(''); }} />
      </>}
      {step === 'name' && <>
        <Field icon={User} label="اسمك" value={name} onChangeText={setName} autoComplete="name" autoFocus />
        <Button block size="lg" title="ابدأ" loading={busy} onPress={verify} />
      </>}
      {mode === 'email' && step === 'phone' && <>
        <Field icon={Mail} label="البريد أو رقم الموبايل" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Field icon={Lock} label="كلمة المرور" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
        <Button block size="lg" title="دخول" loading={busy} onPress={passwordLogin} />
        {DEV_ACCOUNTS.length > 0 && <View style={{ marginTop: 16, gap: 8 }}>
          <Txt size={12} muted center>حسابات المطوّر (Development بس)</Txt>
          <Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>{DEV_ACCOUNTS.map(([label, account, pass]) => <Chip key={account} label={label} active={email === account} onPress={() => { setEmail(account); setPassword(pass); }} />)}</Row>
        </View>}
      </>}
      {mode === 'register' && step === 'phone' && <>
        <Field icon={User} label="اسمك" value={name} onChangeText={setName} autoComplete="name" />
        <Field icon={Mail} label="البريد الإلكتروني" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
        <Field icon={Smartphone} label="الموبايل" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" placeholder="01xxxxxxxxx" />
        <Field icon={Lock} label="كلمة المرور" hint="8 حروف على الأقل" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
        <Button block size="lg" title="اعمل الحساب" loading={busy} onPress={signUp} />
      </>}
      {!!error && <Notice tone="chili" style={{ marginTop: 14 }}>{error}</Notice>}
    </View>
  </Screen>;
}

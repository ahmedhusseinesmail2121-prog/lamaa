import { forwardRef, useEffect, useId, useState } from 'react';
import { ActivityIndicator, Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowRight, Minus, Plus, Star, X, WifiOff } from 'lucide-react-native';
import { font, gradients, MAX_WIDTH, radius, shadow, toneColors, useColors, START, END } from '../lib/theme';
import { mediaUrl } from '../lib/api';
import { STATUS } from '../lib/format';
import { PHOTOS, photoFor } from '../lib/photos';

const native = Platform.OS !== 'web';
const pressStyle = (pressed) => ({ opacity: pressed ? 0.92 : 1, transform: [{ scale: pressed ? 0.975 : 1 }] });

/* ---------------- Text ---------------- */
const weights = { regular: font.regular, medium: font.medium, semibold: font.semibold, bold: font.bold };
export function Txt({ style, weight = 'regular', size = 15, color, muted, center, lines, children, ...rest }) {
  const c = useColors();
  return <Text numberOfLines={lines} {...rest}
    style={[{ fontFamily: weights[weight], fontSize: size, lineHeight: Math.round(size * 1.55), color: color || (muted ? c.muted : c.ink), textAlign: center ? 'center' : START, writingDirection: 'rtl' }, style]}>
    {children}
  </Text>;
}
export const H1 = (p) => <Txt weight="bold" size={28} {...p} />;
export const H2 = (p) => <Txt weight="bold" size={22} {...p} />;
export const H3 = (p) => <Txt weight="semibold" size={16} {...p} />;

/* ---------------- Gradient ---------------- */
/** Diagonal colour background. With `photo`, a real picture shows through the colour. */
export function Gradient({ colors = gradients.brand, style, children, photo, tint = 0.72 }) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return <View style={[{ overflow: 'hidden', backgroundColor: colors[1] || colors[0] }, style]}>
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {!!photo && <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" />}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {colors.map((color, i) => <Stop key={color} offset={i / Math.max(1, colors.length - 1)} stopColor={color} />)}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} opacity={photo ? tint : 1} />
      </Svg>
    </View>
    {children}
  </View>;
}

/* ---------------- Buttons ---------------- */
export function Button({ title, onPress, variant = 'primary', size = 'md', icon: Icon, loading, disabled, style, block, haptic = true, accessibilityLabel }) {
  const c = useColors();
  const palette = {
    primary: { bg: c.tomato, fg: '#fff', border: c.tomato, glow: true },
    secondary: { bg: c.ink, fg: c.bg, border: c.ink },
    ghost: { bg: c.surface, fg: c.ink, border: c.line },
    soft: { bg: c.tomato50, fg: c.tomato, border: c.tomato50 },
    danger: { bg: c.surface, fg: c.chili, border: c.line },
    light: { bg: '#fff', fg: '#E5341B', border: '#fff' },
  }[variant];
  const h = size === 'lg' ? 56 : size === 'sm' ? 38 : 48;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel || title} disabled={disabled || loading}
    onPress={(e) => { if (haptic && native) Haptics.selectionAsync().catch(() => {}); onPress?.(e); }}
    style={({ pressed }) => [{ height: h, paddingHorizontal: size === 'sm' ? 15 : 22, borderRadius: size === 'sm' ? radius.pill : radius.md + 2, backgroundColor: palette.bg, borderWidth: 1, borderColor: palette.border,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: block ? 'stretch' : 'flex-start' },
    palette.glow && !disabled && size !== 'sm' && shadow.brand, pressStyle(pressed), disabled && { opacity: 0.45 }, style]}>
    {loading ? <ActivityIndicator color={palette.fg} /> : Icon ? <Icon size={size === 'sm' ? 16 : 19} color={palette.fg} /> : null}
    {!!title && <Txt weight="semibold" size={size === 'lg' ? 17 : size === 'sm' ? 13.5 : 15} color={palette.fg}>{title}</Txt>}
  </Pressable>;
}

export function IconButton({ icon: Icon, onPress, label, size = 21, style, badge, color, plain }) {
  const c = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8}
    style={({ pressed }) => [{ width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surface2 : plain ? 'transparent' : c.surface, borderWidth: plain ? 0 : 1, borderColor: c.line }, pressStyle(pressed), style]}>
    <Icon size={size} color={color || c.ink} />
    {!!badge && <View style={{ position: 'absolute', top: 5, right: 5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: c.tomato, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
      <Txt size={10} weight="bold" color="#fff" style={{ lineHeight: 14 }}>{badge > 9 ? '9+' : badge}</Txt></View>}
  </Pressable>;
}

export function BackButton({ color }) {
  return <IconButton icon={ArrowRight} label="رجوع" color={color} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}

/** Rounded tinted square holding an icon; used in lists and section headers. */
export function IconTile({ icon: Icon, tone = 'tomato', size = 42, style }) {
  const c = useColors();
  const [bg, fg] = toneColors(c, tone);
  return <View style={[{ width: size, height: size, borderRadius: Math.round(size * 0.34), backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, style]}>
    <Icon size={Math.round(size * 0.48)} color={fg} /></View>;
}

/* ---------------- Layout ---------------- */
export function Screen({ children, scroll = true, padded = true, refreshControl, footer, contentStyle, edges = ['top'] }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const body = scroll
    ? <ScrollView refreshControl={refreshControl} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={[{ padding: padded ? 16 : 0, paddingBottom: footer ? 130 : 36 }, contentStyle]}>{children}</ScrollView>
    : <View style={[{ flex: 1, padding: padded ? 16 : 0 }, contentStyle]}>{children}</View>;
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg, paddingTop: edges.includes('top') ? insets.top : 0 }}>
    {body}
    {footer && <View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 16 + insets.bottom, backgroundColor: c.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }, shadow.lg]}>{footer}</View>}
  </KeyboardAvoidingView>;
}

export function TopBar({ title, right, back = true, sub }) {
  const c = useColors();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 66, paddingVertical: 10, backgroundColor: c.bg }}>
    {back && <BackButton />}
    <View style={{ flex: 1 }}>
      <Txt weight="bold" size={19} lines={1}>{title}</Txt>
      {!!sub && <Txt size={12} muted lines={1}>{sub}</Txt>}
    </View>
    {right}
  </View>;
}

export function Card({ children, style, onPress, padded = true }) {
  const c = useColors();
  const s = [{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, padding: padded ? 16 : 0 }, shadow.sm, style];
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => [s, pressStyle(pressed)]}>{children}</Pressable> : <View style={s}>{children}</View>;
}

/** Title row for a card or page section, with an optional icon and action. */
export function CardTitle({ icon, title, sub, action, tone, style }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }, style]}>
    {icon && <IconTile icon={icon} tone={tone} size={38} />}
    <View style={{ flex: 1 }}><Txt weight="bold" size={17}>{title}</Txt>{!!sub && <Txt size={12.5} muted>{sub}</Txt>}</View>
    {action}
  </View>;
}

export const Row = ({ children, style, gap = 8, center = true }) => <View style={[{ flexDirection: 'row', alignItems: center ? 'center' : 'flex-start', gap }, style]}>{children}</View>;
export const Gap = ({ h = 12 }) => <View style={{ height: h }} />;
export function Divider({ style }) { const c = useColors(); return <View style={[{ height: 1, backgroundColor: c.line, marginVertical: 12 }, style]} />; }

/** Highlighted message inside a screen (warnings, blocked states, tips). */
export function Notice({ icon: Icon, children, tone = 'saffron', style }) {
  const c = useColors();
  const [bg, fg] = toneColors(c, tone);
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: bg, borderRadius: radius.md, padding: 13 }, style]}>
    {Icon && <Icon size={19} color={fg} />}
    <Txt size={13.5} weight="medium" color={fg} style={{ flex: 1 }}>{children}</Txt>
  </View>;
}

/* ---------------- Media ---------------- */
/**
 * Remote picture. When there is none (or it fails to load) a real photo chosen from `name` is shown instead.
 * `tag` marks that stand-in as illustrative, so it isn't taken for the actual dish or place.
 */
export function Img({ uri, name, fallback, tag, tagStyle, style, radius: r = 0, contentFit = 'cover' }) {
  const c = useColors();
  const [failed, setFailed] = useState(null);
  const src = mediaUrl(uri);
  const real = !!src && failed !== src;
  const base = { borderRadius: r, backgroundColor: c.surface2 };
  if (real) return <Image source={{ uri: src }} style={[base, style]} contentFit={contentFit} transition={200} onError={() => setFailed(src)} />;
  const stand = fallback || photoFor(name);
  if (!tag) return <Image source={stand} style={[base, style]} contentFit="cover" />;
  return <View style={[base, { overflow: 'hidden' }, style]}>
    <Image source={stand} style={StyleSheet.absoluteFill} contentFit="cover" />
    <View style={[{ position: 'absolute', backgroundColor: 'rgba(27,16,20,.65)', borderRadius: radius.pill, paddingHorizontal: 9 }, tagStyle || { bottom: 10, end: 10 }]}>
      <Txt size={10.5} color="#fff">صورة توضيحية</Txt></View>
  </View>;
}

/* ---------------- Status & badges ---------------- */
export function Badge({ children, tone = 'muted', style }) {
  const c = useColors();
  const [bg, fg] = toneColors(c, tone);
  return <View style={[{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' }, style]}>
    <Txt size={11.5} weight="semibold" color={fg}>{children}</Txt></View>;
}
export const StatusBadge = ({ status }) => <Badge tone={STATUS[status]?.tone}>{STATUS[status]?.label || status}</Badge>;

export function Stars({ value = 0, size = 16, onChange }) {
  const c = useColors();
  return <Row gap={onChange ? 8 : 2}>{[1, 2, 3, 4, 5].map((i) => {
    const star = <Star key={i} size={size} color={c.saffron} fill={i <= Math.round(value) ? c.saffron : 'transparent'} />;
    return onChange ? <Pressable key={i} hitSlop={6} accessibilityLabel={`${i} نجوم`} onPress={() => onChange(i)}>{star}</Pressable> : star;
  })}</Row>;
}

export function Stepper({ value, onChange, min = 0, max = 50, size = 'md' }) {
  const c = useColors();
  const s = size === 'sm' ? 30 : 38;
  const btn = (Icon, d, label, disabled) => <Pressable accessibilityLabel={label} disabled={disabled} onPress={() => onChange(value + d)} hitSlop={6}
    style={({ pressed }) => [{ width: s, height: s, borderRadius: s / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: d > 0 ? c.tomato : c.surface }, pressStyle(pressed), disabled && { opacity: 0.4 }]}>
    <Icon size={16} strokeWidth={2.6} color={d > 0 ? '#fff' : c.ink} /></Pressable>;
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface2, borderRadius: radius.pill, padding: 3, alignSelf: 'flex-start' }}>
    {btn(Plus, 1, 'زوّد', value >= max)}<Txt weight="bold" size={15} style={{ minWidth: 20 }} center>{value}</Txt>{btn(Minus, -1, 'قلّل', value <= min)}</View>;
}

/* ---------------- Inputs ---------------- */
export const Field = forwardRef(function Field({ label, error, hint, style, inputStyle, multiline, icon: Icon, ...rest }, ref) {
  const c = useColors();
  const [focus, setFocus] = useState(false);
  const align = rest.textAlign || (rest.keyboardType === 'phone-pad' || rest.keyboardType === 'number-pad' || rest.keyboardType === 'email-address' ? END : START);
  return <View style={[{ gap: 6, marginBottom: 14 }, style]}>
    {!!label && <Txt weight="medium" size={13.5}>{label}</Txt>}
    <View style={{ flexDirection: 'row', alignItems: multiline ? 'flex-start' : 'center', gap: 10, minHeight: multiline ? 92 : 54, borderWidth: 1.5, borderColor: error ? c.chili : focus ? c.tomato : c.line, borderRadius: radius.md, paddingHorizontal: 14, backgroundColor: focus ? c.surface : c.surface2 }}>
      {Icon && <View style={{ paddingTop: multiline ? 15 : 0 }}><Icon size={19} color={focus ? c.tomato : c.muted} /></View>}
      <TextInput ref={ref} placeholderTextColor={c.muted} multiline={multiline} {...rest}
        onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
        style={[{ flex: 1, minWidth: 0, minHeight: multiline ? 88 : 50, paddingVertical: multiline ? 12 : 0,
          fontFamily: font.regular, fontSize: 16, color: c.ink, textAlign: align, textAlignVertical: multiline ? 'top' : 'center' }, Platform.OS === 'web' && { outlineStyle: 'none' }, inputStyle]} />
    </View>
    {!!error && <Txt size={13} color={c.chili}>{error}</Txt>}
    {!error && !!hint && <Txt size={12.5} muted>{hint}</Txt>}
  </View>;
});

export function Toggle({ value, onChange, label, sub }) {
  const c = useColors();
  return <Pressable onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }} accessibilityRole="switch" accessibilityState={{ checked: value }}>
    <View style={{ flex: 1 }}><Txt weight="semibold">{label}</Txt>{!!sub && <Txt size={13} muted>{sub}</Txt>}</View>
    <View style={!native && { direction: 'ltr' }}><Switch value={value} onValueChange={onChange} trackColor={{ true: c.herb, false: c.lineStrong }} thumbColor="#fff" {...(!native && { activeThumbColor: '#fff' })} /></View>
  </Pressable>;
}

export function Choice({ selected, onPress, icon: Icon, title, sub, right, disabled }) {
  const c = useColors();
  return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected, disabled }}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: radius.md, borderWidth: 1.5, borderColor: selected ? c.tomato : c.line,
      backgroundColor: selected ? c.tomato50 : c.surface, marginBottom: 10 }, pressStyle(pressed), disabled && { opacity: 0.5 }]}>
    {Icon && <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: selected ? c.tomato : c.surface2, alignItems: 'center', justifyContent: 'center' }}><Icon size={19} color={selected ? '#fff' : c.ink2} /></View>}
    <View style={{ flex: 1 }}><Txt weight="semibold">{title}</Txt>{!!sub && <Txt size={12.5} muted>{sub}</Txt>}</View>
    {right}
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? c.tomato : c.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
      {selected && <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: c.tomato }} />}</View>
  </Pressable>;
}

export function Segmented({ options, value, onChange }) {
  const c = useColors();
  return <View style={{ flexDirection: 'row', backgroundColor: c.surface2, borderRadius: radius.md + 2, padding: 4, borderWidth: 1, borderColor: c.line }}>
    {options.map((o) => <Pressable key={String(o.value)} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ selected: value === o.value }}
      style={[{ flex: 1, height: 40, borderRadius: radius.md - 2, alignItems: 'center', justifyContent: 'center', backgroundColor: value === o.value ? c.surface : 'transparent' }, value === o.value && shadow.sm]}>
      <Txt weight={value === o.value ? 'bold' : 'medium'} size={14} color={value === o.value ? c.tomato : c.muted}>{o.label}</Txt></Pressable>)}
  </View>;
}

export function Chip({ label, active, onPress, icon: Icon }) {
  const c = useColors();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, height: 40, borderRadius: radius.pill, borderWidth: 1, borderColor: active ? c.tomato : c.line, backgroundColor: active ? c.tomato : c.surface }, pressStyle(pressed)]}>
    {Icon && <Icon size={15} color={active ? '#fff' : c.ink2} />}
    <Txt size={13.5} weight={active ? 'semibold' : 'medium'} color={active ? '#fff' : c.ink}>{label}</Txt></Pressable>;
}

/* ---------------- Sheet (bottom modal) ---------------- */
export function Sheet({ visible, onClose, title, children, footer, full }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]} onPress={onClose} accessibilityLabel="قفل" />
      <View style={[{ width: '100%', maxWidth: native ? undefined : MAX_WIDTH, alignSelf: 'center', backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: full ? '94%' : '88%', paddingBottom: footer ? 0 : insets.bottom + 8 }, shadow.lg]}>
        <View style={{ alignItems: 'center', paddingTop: 10 }}><View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: c.lineStrong }} /></View>
        {!!title && <Row style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}><H2 style={{ flex: 1 }} size={20}>{title}</H2><IconButton icon={X} label="قفل" onPress={onClose} size={18} /></Row>}
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: title ? 6 : 16 }}>{children}</ScrollView>
        {footer && <View style={{ padding: 16, paddingBottom: 16 + insets.bottom, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.surface }}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

/* ---------------- States ---------------- */
const EMPTY_PHOTOS = { search: 'spread', receipt: 'bag', wallet: 'wallet', pin: 'street', bike: 'courier', bell: 'phone', heart: 'restaurant', store: 'restaurant', food: 'oriental' };
export function Empty({ icon = 'food', title, children, action }) {
  const c = useColors();
  return <View style={{ alignItems: 'center', paddingVertical: 36, paddingHorizontal: 24, gap: 10 }}>
    <View style={[{ alignSelf: 'stretch', borderRadius: radius.xl, backgroundColor: c.surface2, marginBottom: 8 }, shadow.md]}>
      <Image source={PHOTOS[EMPTY_PHOTOS[icon]] || PHOTOS.spread} style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: radius.xl }} contentFit="cover" />
    </View>
    <Txt weight="bold" size={19} center>{title}</Txt>
    {!!children && <Txt muted center size={14}>{children}</Txt>}
    {!!action && <View style={{ marginTop: 8, alignItems: 'center' }}>{action}</View>}
  </View>;
}
export function Loader({ full = true }) {
  const c = useColors();
  return <View style={{ flex: full ? 1 : 0, padding: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: full ? c.bg : 'transparent' }}><ActivityIndicator color={c.tomato} size="large" /></View>;
}
export function ErrorBox({ message, onRetry }) {
  return <View style={{ alignItems: 'center', padding: 32, gap: 14 }}>
    <IconTile icon={WifiOff} size={68} />
    <Txt center weight="medium">{message}</Txt>
    {onRetry && <Button title="جرّب تاني" onPress={onRetry} style={{ alignSelf: 'center' }} />}
  </View>;
}
export function Skeleton({ style }) {
  const c = useColors();
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ backgroundColor: c.surface2, borderRadius: radius.md, opacity: pulse }, style]} />;
}

export { gradients };

/** Loads async data with loading/error/reload; keeps the previous data while reloading. */
export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ data: undefined, loading: true, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.resolve().then(fn).then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: e?.response?.data?.message || (e?.response ? 'حصلت مشكلة' : 'مش قادرين نوصل للسيرفر. اتأكد إن النت شغال.') })));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), setData: (u) => setState((s) => ({ ...s, data: typeof u === 'function' ? u(s.data) : u })) };
}

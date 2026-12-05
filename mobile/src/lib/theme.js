import { Platform, useColorScheme } from 'react-native';

/**
 * On phones the app is forced RTL, and React Native swaps 'left'/'right' for text in RTL,
 * so 'left' means "start" (the right edge). The web preview doesn't swap, so it needs the physical side.
 */
export const START = Platform.OS === 'web' ? 'right' : 'left';
export const END = Platform.OS === 'web' ? 'left' : 'right';

/** Same palette as the website: tomato, saffron, warm ink on cream; dark mode mirrors the web dark theme. */
const light = {
  bg: '#FFFDF9', surface: '#FFFFFF', surface2: '#FBF4EA', line: '#EFE4D6', lineStrong: '#DCCBB6',
  ink: '#2A1A1F', ink2: '#5A4A4F', muted: '#8A7A73',
  tomato: '#E5341B', tomato50: '#FDECE8', saffron: '#FFB627', saffron50: '#FFF5DD', herb: '#1E8E5A', herb50: '#E6F4EC',
  info: '#2563A8', info50: '#E8F0FA', violet: '#6B4FB8', violet50: '#EFEAFA', chili: '#C0392B', overlay: 'rgba(42,26,31,0.45)',
};
const dark = {
  bg: '#17100F', surface: '#221917', surface2: '#2B201D', line: '#3A2D29', lineStrong: '#4C3C37',
  ink: '#F7EDE6', ink2: '#D9CBC3', muted: '#A8978F',
  tomato: '#FF5A3D', tomato50: '#3A1E18', saffron: '#FFC24D', saffron50: '#3A2E15', herb: '#3DBB7E', herb50: '#173226',
  info: '#6FA6E8', info50: '#1C2A3B', violet: '#A48BE8', violet50: '#2A2340', chili: '#FF7A6A', overlay: 'rgba(0,0,0,0.6)',
};
export const useColors = () => (useColorScheme() === 'dark' ? dark : light);

export const font = {
  regular: 'ReadexPro_400Regular', medium: 'ReadexPro_500Medium', semibold: 'ReadexPro_600SemiBold', bold: 'ReadexPro_700Bold',
};
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 };

/** Soft, warm elevation. `boxShadow` works on both the new architecture and the web preview. */
export const shadow = {
  sm: { boxShadow: '0px 2px 8px rgba(42, 26, 31, 0.06)' },
  md: { boxShadow: '0px 8px 24px rgba(42, 26, 31, 0.09)' },
  lg: { boxShadow: '0px 14px 36px rgba(42, 26, 31, 0.16)' },
  brand: { boxShadow: '0px 8px 20px rgba(229, 52, 27, 0.32)' },
};

/** Brand gradients, the same in light and dark mode so white text always reads on them. */
export const gradients = {
  brand: ['#FF6A3D', '#E5341B', '#B81F16'],
  night: ['#4A2C35', '#2A1A1F', '#1B1014'],
  gold: ['#FFD36B', '#FFB627', '#F39314'],
  herb: ['#2FAE76', '#1E8E5A', '#136B43'],
};

/** Warm accents of the home-food section (same as the website). */
export const homeFood = { clay: '#B5562F', olive: '#4D6B3C' };

/** Phone-sized column used by the web preview on wide screens. */
export const MAX_WIDTH = 480;
export const space = (n) => n * 4;
export const toneColors = (c, tone) => ({
  saffron: [c.saffron50, '#8A5A00'], info: [c.info50, c.info], violet: [c.violet50, c.violet], chili: [c.tomato50, c.tomato],
  herb: [c.herb50, c.herb], muted: [c.surface2, c.muted], tomato: [c.tomato50, c.tomato],
}[tone] || [c.surface2, c.ink2]);

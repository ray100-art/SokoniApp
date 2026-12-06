// Layout sizes shared by the shop and admin screens.
// (The app's colours live in constants/colors.ts.)

// The web stylesheet: fonts, and the keyboard focus ring on admin screens
import '@/global.css';

import { Platform } from 'react-native';

// Space to leave at the bottom of a page so the tab bar doesn't cover it
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;

// Pages stop growing wider than this on big screens and tablets
export const MaxContentWidth = 800;

// Browsing pages (home, categories, search, a product) use a full desktop width
export const WideContentWidth = 1200;

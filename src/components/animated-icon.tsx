// The opening screen on phones: it copies the native splash screen (the
// Sokoni bag on a plain background, set in app.json), then fades it out once
// the app has drawn its first screen, so the change-over isn't a jump.
import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

const DURATION = 600;

// The same colours as the splash screen in app.json. Like the native splash,
// these follow the phone's light or dark setting, not the app's own setting.
const LIGHT_BACKGROUND = '#FFFFFF';
const DARK_BACKGROUND = '#101914';

const fadeOut = new Keyframe({
  0: { opacity: 1 },
  20: { opacity: 1 },
  70: { opacity: 0, easing: Easing.elastic(0.7) },
  100: { opacity: 0, easing: Easing.elastic(0.7) },
});

export function AnimatedSplashOverlay() {
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);
  const backgroundColor = useColorScheme() === 'dark' ? DARK_BACKGROUND : LIGHT_BACKGROUND;

  if (!visible) return null;

  const image = <Image style={styles.splashImage} source={require('@/assets/images/splash-icon.png')} />;

  return animate ? (
    <Animated.View
      entering={fadeOut.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
      style={[styles.splashOverlay, { backgroundColor }]}>
      {image}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={[styles.splashOverlay, { backgroundColor }]}>
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  splashImage: {
    // Same size as the native splash screen (app.json), so the hand-over is seamless
    width: 120,
    height: 120,
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});

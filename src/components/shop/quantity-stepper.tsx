import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/constants/colors';
import { useThemedStyles } from '@/context/appearance';

// "−  2  +" control. The buttons switch off at the minimum and maximum.
export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max,
  label = 'Quantity',
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max: number;
  label?: string;
}) {
  const styles = useThemedStyles(createStyles);

  const canDecrease = value > min;
  const canIncrease = value < max;

  return (
    <View style={styles.row} accessibilityLabel={`${label}: ${value}`}>
      <StepButton
        symbol="−"
        accessibilityLabel={`Decrease ${label.toLowerCase()}`}
        disabled={!canDecrease}
        onPress={() => onChange(value - 1)}
      />
      <Text style={styles.value}>{value}</Text>
      <StepButton
        symbol="+"
        accessibilityLabel={`Increase ${label.toLowerCase()}`}
        disabled={!canIncrease}
        onPress={() => onChange(value + 1)}
      />
    </View>
  );
}

function StepButton({
  symbol,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  symbol: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}>
      <Text style={[styles.symbol, disabled && styles.symbolDisabled]}>{symbol}</Text>
    </Pressable>
  );
}

const createStyles = (AppColors: Palette) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: AppColors.border,
    borderRadius: 8,
    alignSelf: 'flex-start',
    backgroundColor: AppColors.surface,
  },
  button: {
    minWidth: 36, // grow with large phone text
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: {
    backgroundColor: AppColors.inputBg,
  },
  symbol: {
    fontSize: 18,
    color: AppColors.text,
  },
  symbolDisabled: {
    color: AppColors.border,
  },
  value: {
    minWidth: 32,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '600',
    color: AppColors.text,
  },
});

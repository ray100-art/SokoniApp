import { SymbolView } from 'expo-symbols';
import type { ColorValue } from 'react-native';

// The app's icons, by name. Each uses Apple's SF Symbols on iPhone and
// Google's Material Symbols on Android and the web, so they look native everywhere.
const icons = {
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  star: { ios: 'star', android: 'star_outline', web: 'star_outline' },
  settings: { ios: 'gearshape', android: 'settings', web: 'settings' },
  pin: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  wallet: { ios: 'creditcard', android: 'credit_card', web: 'credit_card' },
  returns: { ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  bolt: { ios: 'bolt.fill', android: 'bolt', web: 'bolt' },
  cart: { ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' },
  package: { ios: 'shippingbox', android: 'inventory_2', web: 'inventory_2' },
  help: { ios: 'questionmark.circle', android: 'help', web: 'help' },
  person: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  check: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  tick: { ios: 'checkmark', android: 'check', web: 'check' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  truck: { ios: 'truck.box', android: 'local_shipping', web: 'local_shipping' },
  image: { ios: 'photo', android: 'image', web: 'image' },
  // Used by the admin screens
  dashboard: { ios: 'square.grid.2x2', android: 'dashboard', web: 'dashboard' },
  receipt: { ios: 'doc.text', android: 'receipt_long', web: 'receipt_long' },
  tag: { ios: 'tag', android: 'sell', web: 'sell' },
  more: { ios: 'ellipsis.circle', android: 'more_horiz', web: 'more_horiz' },
  store: { ios: 'storefront', android: 'storefront', web: 'storefront' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  refresh: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  palette: { ios: 'circle.lefthalf.filled', android: 'contrast', web: 'contrast' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  open: { ios: 'arrow.up.right', android: 'arrow_outward', web: 'arrow_outward' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  chart: { ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
} as const;

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName;
  size?: number;
  color: ColorValue;
}) {
  return <SymbolView name={icons[name]} size={size} tintColor={color} />;
}

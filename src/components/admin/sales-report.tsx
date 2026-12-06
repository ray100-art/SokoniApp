// What the Reports screen shows, given the report from the database.
// The screen (src/app/admin/sales.tsx) loads it; this file only draws it.
//
//   Headline         ordered value, big, compared with the period before;
//                    below it, quieter: orders, average order, cancelled
//                    and refunded
//   Chart            ordered value (or number of orders) per day or week, as
//                    bars. Point at or tap a bar to read its numbers; "Show as
//                    table" lists them all
//   Orders by status the orders placed in the period, by where they stand now.
//                    Tap one to see those orders in Orders, for the same days
//   Best sellers     the top products by pieces or by order value, each with
//                    a thin bar to compare them, and what's still owed
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { ShowMore, TableCells, TableHead, useTableLayout, type Column } from '@/components/admin/lists';
import { radius, space, useAdminLayout, useAdminStyles, useAdminTheme, type AdminPalette } from '@/components/admin/theme';
import { createAdminStyles, Divider, FilterChips, Message, Panel, PressRow, Section, TextButton } from '@/components/admin/ui';
import {
  ORDER_FILTERS, SALES_PERIODS, type BestSeller, type DbOrderStatus, type SalesBucket, type SalesReport,
} from '@/data/admin-api';
import { formatDayMonth, formatDayRange, formatPrice } from '@/utils/format';

// ---------------------------------------------------------------------------
// Words for dates and numbers
// ---------------------------------------------------------------------------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// "Fri 5 Dec"
const fullDay = (date: Date) => `${DAYS[date.getDay()]} ${formatDayMonth(date)}`;

const plural = (count: number, one: string, many: string) => `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;

// "last 7 days"
const periodWords = (report: SalesReport) => SALES_PERIODS.find((p) => p.id === report.period)?.label.toLowerCase() ?? '';

// What one bar stands for, in words: "Fri 5 Dec" or "Week of 1–7 Dec"
function bucketName(bucket: SalesBucket, step: SalesReport['step'], isLast: boolean) {
  if (step === 'day') return fullDay(bucket.start);
  return `${isLast ? 'This week so far' : 'Week of'} ${formatDayRange(bucket.start, bucket.finish)}`;
}

// "Up 12% on the 7 days before", "Down 5% …", "Same as …"
function changeText(now: number, before: number, period: SalesReport['period']) {
  const words = SALES_PERIODS.find((p) => p.id === period)?.before ?? 'the period before';
  if (before === 0) return now === 0 ? `None in ${words} either` : `None in ${words}`;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return `Same as ${words}`;
  return `${percent > 0 ? 'Up' : 'Down'} ${Math.abs(percent)}% on ${words}`;
}

// Very big totals shortened so they still fit a phone: KSh 123.4M
function bigPrice(amount: number) {
  if (amount < 100_000_000) return formatPrice(amount);
  return `KSh ${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

// Axis numbers: in full under 10,000 (2,500), shortened from there (12K, 1.5M).
// One style for the whole axis, chosen by its top number.
function axisNumber(value: number, top: number) {
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (top >= 1_000_000) return value === 0 ? '0' : `${trim(value / 1_000_000)}M`;
  if (top >= 10_000) return value === 0 ? '0' : `${trim(value / 1_000)}K`;
  return value.toLocaleString('en-GB');
}

// Round gridlines: steps of 1, 2, 2.5 or 5 (times 10, 100, …), at most 4 of
// them. Counts (wholeNumbers) never get a step of 2.5 or less than 1.
function axisTicks(max: number, wholeNumbers: boolean) {
  if (max <= 0) return wholeNumbers ? [0, 1, 2, 3, 4] : [0, 250, 500, 750, 1000];
  const raw = max / 4;
  const size = 10 ** Math.floor(Math.log10(raw));
  const steps = [1, 2, 2.5, 5, 10].map((n) => n * size).filter((n) => !wholeNumbers || Number.isInteger(n));
  const step = Math.max(wholeNumbers ? 1 : 0, steps.find((n) => n >= raw) ?? 10 * size);
  const count = Math.ceil(max / step);
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

// ---------------------------------------------------------------------------
// The whole report
// ---------------------------------------------------------------------------

export function SalesReportBody({ report, error, isRefreshing }: { report: SalesReport; error: string; isRefreshing: boolean }) {
  const styles = useAdminStyles(createStyles);
  return (
    <>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {formatDayRange(report.from, report.to)} · Nairobi time{isRefreshing ? ' · Updating…' : ''}
      </Text>
      {!!error && <Message tone="error" text={`Showing the last report loaded. ${error}`} />}
      <Headline report={report} />
      <SalesChart report={report} />
      <StatusBreakdown report={report} />
      <BestSellers report={report} />
      <Text style={styles.muted}>
        {report.refunded
          ? 'Ordered value is every order that isn’t cancelled or refunded, delivery included, on the day it was placed. It isn’t money received: it includes orders still waiting to be paid.'
          : 'Ordered value is every order that isn’t cancelled, delivery included. It isn’t money received, and refunds aren’t taken off yet: run 23_ratings_refunds_cards.sql in Supabase for that.'}
      </Text>
    </>
  );
}

// ---------------------------------------------------------------------------
// Headline: one big number, three quiet ones
// ---------------------------------------------------------------------------

type SmallFigure = { label: string; value: string; note: string };

function Headline({ report }: { report: SalesReport }) {
  const styles = useAdminStyles(createStyles);
  const { contentWidth, largeText } = useAdminLayout();
  const { totals, previous, cancelled, refunded, period } = report;
  const average = totals.orders > 0 ? Math.round(totals.value / totals.orders) : 0;
  const averageBefore = previous.orders > 0 ? Math.round(previous.value / previous.orders) : 0;
  const change = changeText(totals.value, previous.value, period);

  const figures: SmallFigure[] = [
    { label: 'Orders', value: totals.orders.toLocaleString('en-GB'), note: changeText(totals.orders, previous.orders, period) },
    {
      label: 'Average order', value: totals.orders > 0 ? formatPrice(average) : '—',
      note: totals.orders > 0 ? changeText(average, averageBefore, period) : 'No orders yet',
    },
    {
      label: 'Cancelled', value: formatPrice(cancelled.value),
      note: cancelled.orders > 0 ? `${plural(cancelled.orders, 'order', 'orders')}, not counted above` : 'No orders cancelled',
    },
    ...(refunded ? [{
      label: 'Refunded', value: formatPrice(refunded.value),
      note: refunded.orders > 0 ? `${plural(refunded.orders, 'order', 'orders')}, not counted above` : 'No orders refunded',
    }] : []),
  ];
  // Side by side where each gets a fair width (four need more room than
  // three); on phones, one line each
  const sideBySide = !largeText && contentWidth >= (figures.length > 3 ? 760 : 600);

  return (
    <Panel>
      <View style={styles.hero} accessible accessibilityLabel={`Ordered value: ${formatPrice(totals.value)}. ${change}`}>
        <Text style={styles.heroLabel}>Ordered value</Text>
        <Text style={[styles.heroValue, styles.number]}>{bigPrice(totals.value)}</Text>
        <Text style={styles.muted}>{change}</Text>
      </View>
      <Divider />
      <View style={sideBySide ? styles.smallRow : undefined}>
        {figures.map((figure, index) => (
          <View key={figure.label} accessible accessibilityLabel={`${figure.label}: ${figure.value === '—' ? 'none' : figure.value}. ${figure.note}`}
            style={[
              sideBySide ? styles.smallColumn : styles.smallLine,
              index > 0 && (sideBySide ? styles.borderLeft : styles.borderTop),
            ]}>
            <View style={sideBySide ? undefined : styles.flex}>
              <Text style={styles.smallLabel}>{figure.label}</Text>
              {sideBySide && <Text style={[styles.smallValue, styles.number]}>{figure.value}</Text>}
              <Text style={styles.smallNote}>{figure.note}</Text>
            </View>
            {!sideBySide && <Text style={[styles.smallValue, styles.number]}>{figure.value}</Text>}
          </View>
        ))}
      </View>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Chart
// ---------------------------------------------------------------------------

const PLOT_HEIGHT = 180;
const AXIS_WIDTH = 48;
const LABEL_WIDTH = 64;
// Room each date label along the bottom needs: day names (Mon) are shorter than dates (5 Dec)
const MIN_LABEL_GAP = { short: 34, long: 60 };

type Measure = 'value' | 'orders';
const MEASURES: { id: Measure; label: string }[] = [
  { id: 'value', label: 'Order value' },
  { id: 'orders', label: 'Orders' },
];

type PressState = { pressed: boolean; hovered?: boolean };

function SalesChart({ report }: { report: SalesReport }) {
  const styles = useAdminStyles(createStyles);
  const { colors } = useAdminTheme();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [measure, setMeasure] = useState<Measure>('value');

  const { buckets, step } = report;
  const amountOf = (bucket: SalesBucket) => (measure === 'value' ? bucket.value : bucket.orders);
  const ticks = axisTicks(Math.max(...buckets.map(amountOf)), measure === 'orders');
  const top = ticks[ticks.length - 1];
  const slot = width / buckets.length;
  const barWidth = Math.max(2, Math.min(24, slot - 2)); // thin bars, with at least 2px between neighbours
  const lastIndex = buckets.length - 1;

  // Date labels along the bottom: as many as fit, always including the newest
  const gap = report.period === '7d' ? MIN_LABEL_GAP.short : MIN_LABEL_GAP.long;
  const labelEvery = Math.max(1, Math.ceil(gap / Math.max(slot, 1)));
  const labelFor = (bucket: SalesBucket, index: number) => {
    if (report.period === '7d') return index === lastIndex ? 'Today' : DAYS[bucket.start.getDay()];
    return formatDayMonth(bucket.start);
  };

  // A bar's numbers in words, the chosen measure first
  const numbersOf = (bucket: SalesBucket) => (measure === 'value'
    ? `${formatPrice(bucket.value)} · ${plural(bucket.orders, 'order', 'orders')}`
    : `${plural(bucket.orders, 'order', 'orders')} · ${formatPrice(bucket.value)}`);

  const chosen = selected !== null ? buckets[selected] : null;
  const noSales = buckets.every((b) => b.orders === 0);
  const hint = Platform.OS === 'web' ? 'Point at or tap a bar to see its numbers.' : 'Tap a bar to see its numbers.';
  const weeks = step === 'week' ? '. Weeks run Monday to Sunday' : '';

  return (
    <Section title={step === 'day' ? 'Per day' : 'Per week'}
      subtitle={asTable ? `Orders and ordered value${weeks}` : `${measure === 'value' ? 'Ordered value in KSh' : 'Number of orders'}${weeks}`}
      action={<TextButton label={asTable ? 'Show as chart' : 'Show as table'} icon={asTable ? 'chart' : 'receipt'}
        onPress={() => setAsTable((value) => !value)} />}>
      {asTable ? (
        <SalesTable report={report} />
      ) : (
        <>
          <FilterChips label="Show in the chart" options={MEASURES} value={measure}
            onChange={(next) => { setMeasure(next); setSelected(null); }} />
          <Panel padded>
            {/* What the chosen bar stands for */}
            <View style={styles.readout} accessibilityLiveRegion="polite">
              {chosen ? (
                <>
                  <Text style={styles.strong}>{bucketName(chosen, step, selected === lastIndex)}</Text>
                  <Text style={[styles.body, styles.number]}>{numbersOf(chosen)}</Text>
                </>
              ) : (
                <Text style={styles.muted}>{noSales ? 'No orders in this period yet.' : hint}</Text>
              )}
            </View>

            <View style={styles.chartRow}>
              {/* Amounts up the side, level with their gridlines */}
              <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {ticks.map((tick) => (
                  <Text key={tick} style={[styles.axisText, { bottom: (tick / top) * PLOT_HEIGHT - 9 }]}>
                    {axisNumber(tick, top)}
                  </Text>
                ))}
              </View>

              <View style={styles.plot} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
                // On the web, leaving the chart clears the readout again
                {...(Platform.OS === 'web' ? { onPointerLeave: () => setSelected(null) } : {})}>
                {ticks.map((tick) => (
                  <View key={tick} style={[styles.gridline, tick === 0 && styles.baseline, { bottom: (tick / top) * PLOT_HEIGHT }]} />
                ))}
                <View style={styles.bars}>
                  {width > 0 && buckets.map((bucket, index) => {
                    const amount = amountOf(bucket);
                    const height = amount > 0 ? Math.max(2, (amount / top) * PLOT_HEIGHT) : 0;
                    const isChosen = selected === index;
                    return (
                      <Pressable key={bucket.start.toISOString()}
                        onPress={() => setSelected(isChosen ? null : index)}
                        onHoverIn={() => setSelected(index)}
                        onFocus={() => setSelected(index)}
                        accessibilityLabel={`${bucketName(bucket, step, index === lastIndex)}: ${numbersOf(bucket).replace(' · ', ', ')}`}
                        style={({ pressed }: PressState) => [styles.slot, isChosen && styles.slotChosen, pressed && styles.slotPressed]}>
                        {height > 0 && (
                          <View style={[styles.bar, { width: barWidth, height, backgroundColor: colors.chart }]} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            {/* Dates along the bottom */}
            <View style={styles.dates} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {width > 0 && buckets.map((bucket, index) => (lastIndex - index) % labelEvery === 0 && (
                <Text key={bucket.start.toISOString()} numberOfLines={1}
                  style={[styles.dateText, { left: AXIS_WIDTH + index * slot + slot / 2 - LABEL_WIDTH / 2 }]}>
                  {labelFor(bucket, index)}
                </Text>
              ))}
            </View>
          </Panel>
        </>
      )}
    </Section>
  );
}

// The chart's numbers as a list, newest first
function SalesTable({ report }: { report: SalesReport }) {
  const styles = useAdminStyles(createStyles);
  const columns = useTableLayout(520);
  const lastIndex = report.buckets.length - 1;
  const tableColumns: Column[] = [
    { key: 'when', label: report.step === 'day' ? 'Day' : 'Week' },
    { key: 'orders', label: 'Orders', width: 90, align: 'right' },
    { key: 'value', label: 'Ordered value', width: 140, align: 'right' },
  ];
  const rows = report.buckets.map((bucket, index) => ({ bucket, index })).reverse();

  return (
    <Panel>
      {columns && <TableHead columns={tableColumns} />}
      {rows.map(({ bucket, index }, row) => {
        const name = bucketName(bucket, report.step, index === lastIndex);
        return (
          <View key={bucket.start.toISOString()}>
            {row > 0 && <Divider />}
            <View style={styles.tableRow} accessible
              accessibilityLabel={`${name}: ${formatPrice(bucket.value)} from ${plural(bucket.orders, 'order', 'orders')}`}>
              {columns ? (
                <TableCells columns={tableColumns} cells={{
                  when: <Text style={styles.body}>{name}</Text>,
                  orders: <Text style={[styles.body, styles.number]}>{bucket.orders}</Text>,
                  value: <Text style={[styles.strongish, styles.number]}>{formatPrice(bucket.value)}</Text>,
                }} />
              ) : (
                <View style={styles.lineBetween}>
                  <View style={styles.flex}>
                    <Text style={styles.body}>{name}</Text>
                    <Text style={styles.muted}>{plural(bucket.orders, 'order', 'orders')}</Text>
                  </View>
                  <Text style={[styles.strongish, styles.number]}>{formatPrice(bucket.value)}</Text>
                </View>
              )}
            </View>
          </View>
        );
      })}
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Orders by status
// ---------------------------------------------------------------------------

const statusLabel = (status: DbOrderStatus) => ORDER_FILTERS.find((f) => f.id === status)?.label ?? status;

// Orders, showing only those placed on the report's days (and one status)
function openOrders(report: SalesReport, filter: DbOrderStatus | 'all') {
  router.push({ pathname: '/admin/orders', params: { filter, from: report.range.from, to: report.range.to } });
}

function StatusBreakdown({ report }: { report: SalesReport }) {
  const styles = useAdminStyles(createStyles);
  const { statuses } = report;
  const placed = statuses?.reduce((sum, s) => sum + s.orders, 0) ?? 0;
  const days = formatDayRange(report.from, report.to);

  return (
    <Section title="Orders by status"
      subtitle={statuses
        ? `The ${plural(placed, 'order', 'orders')} placed ${days}, by where they stand now. Cancelled ones included.`
        : `Orders placed ${days}, by where they stand now.`}
      action={<TextButton label="View orders" icon="receipt" accessibilityLabel={`View the orders placed ${days}`}
        onPress={() => openOrders(report, 'all')} />}>
      {!statuses ? (
        <Message tone="info" text="To see this, run supabase/19_reports.sql in Supabase." />
      ) : (
        <Panel>
          {statuses.map((item, index) => {
            const content = (
              <View style={styles.lineBetween}>
                <Text style={[styles.statusLabel, item.orders === 0 && styles.mutedText]}>{statusLabel(item.status)}</Text>
                <View style={styles.statusNumbers}>
                  <Text style={[item.orders > 0 ? styles.strongish : styles.muted, styles.number, styles.right]}>
                    {plural(item.orders, 'order', 'orders')}
                  </Text>
                  {item.orders > 0 && <Text style={[styles.muted, styles.number, styles.right]}>{formatPrice(item.value)}</Text>}
                </View>
              </View>
            );
            return (
              <View key={item.status}>
                {index > 0 && <Divider />}
                {item.orders > 0 ? (
                  <PressRow onPress={() => openOrders(report, item.status)}
                    accessibilityLabel={`${statusLabel(item.status)}: ${plural(item.orders, 'order', 'orders')}, ${formatPrice(item.value)}. Opens these orders`}>
                    {content}
                  </PressRow>
                ) : (
                  // Nothing to open, so not a button: same spacing as a row, without the arrow
                  <View style={styles.staticRow} accessible accessibilityLabel={`${statusLabel(item.status)}: no orders`}>
                    {content}
                  </View>
                )}
              </View>
            );
          })}
        </Panel>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Best sellers
// ---------------------------------------------------------------------------

type SortBy = 'units' | 'value';
const SORTS: { id: SortBy; label: string }[] = [
  { id: 'units', label: 'Pieces' },
  { id: 'value', label: 'Order value' },
];
const FIRST_SHOWN = 5;

const BEST_COLUMNS: Column[] = [
  { key: 'rank', label: '#', width: 32 },
  { key: 'product', label: 'Product' },
  { key: 'units', label: 'Pieces', width: 80, align: 'right' },
  { key: 'value', label: 'Value', width: 130, align: 'right' },
];

function BestSellers({ report }: { report: SalesReport }) {
  const styles = useAdminStyles(createStyles);
  const columns = useTableLayout(620);
  const [sortBy, setSortBy] = useState<SortBy>('units');
  const [showAll, setShowAll] = useState(false);

  // By value only once 19_reports.sql has added that list
  const canSortByValue = report.bestByValue !== null;
  const byValue = sortBy === 'value' && canSortByValue;
  const list = byValue ? report.bestByValue ?? [] : report.bestSellers;
  const shown = showAll ? list : list.slice(0, FIRST_SHOWN);
  // The thin bars compare each product with the first one in the list
  const amountOf = (item: BestSeller) => (byValue ? item.value : item.units);
  const biggest = Math.max(1, ...list.map(amountOf));
  const anyOwed = list.some((item) => (item.owed ?? 0) > 0);

  const subtitle = byValue
    ? `Highest order value, ${periodWords(report)}. Value is the items only, without delivery`
    : `Most pieces ordered, ${periodWords(report)}: ${plural(report.totals.units, 'piece', 'pieces')} in all. Value is the items only, without delivery`;

  return (
    <Section title="Best sellers" subtitle={subtitle}>
      {canSortByValue && list.length > 0 && (
        <FilterChips label="Sort best sellers by" options={SORTS} value={sortBy} onChange={setSortBy} />
      )}
      <Panel>
        {list.length === 0 && (
          <View style={styles.tableRow}><Text style={styles.body}>Nothing sold in this period yet.</Text></View>
        )}
        {list.length > 0 && columns && <TableHead columns={BEST_COLUMNS} />}
        {shown.map((item, index) => {
          const owed = item.owed ?? 0;
          const bar = <ShareBar share={amountOf(item) / biggest} />;
          const owedLine = owed > 0 && <Text style={styles.warning}>Currently owed: {plural(owed, 'unit', 'units')}</Text>;
          return (
            <View key={item.productId}>
              {index > 0 && <Divider />}
              <PressRow onPress={() => router.push({ pathname: '/admin/product/[id]', params: { id: item.productId } })}
                accessibilityLabel={[
                  `Number ${index + 1}: ${item.title}`,
                  `${plural(item.units, 'piece', 'pieces')} in ${plural(item.orders, 'order', 'orders')}, ${formatPrice(item.value)}`,
                  owed > 0 ? `Currently owed: ${plural(owed, 'unit', 'units')}` : '',
                ].filter(Boolean).join('. ')}>
                {columns ? (
                  <TableCells columns={BEST_COLUMNS} cells={{
                    rank: <Text style={[styles.muted, styles.number]}>{index + 1}</Text>,
                    product: (
                      <View style={styles.bestText}>
                        <Text style={styles.body} numberOfLines={2}>{item.title}</Text>
                        {bar}
                        {owedLine}
                      </View>
                    ),
                    units: <Text style={[byValue ? styles.body : styles.strongish, styles.number]}>{item.units.toLocaleString('en-GB')}</Text>,
                    value: <Text style={[byValue ? styles.strongish : styles.body, styles.number]}>{formatPrice(item.value)}</Text>,
                  }} />
                ) : (
                  <View style={styles.bestRow}>
                    <Text style={[styles.rank, styles.number]}>{index + 1}</Text>
                    <View style={[styles.flex, styles.bestText]}>
                      <Text style={styles.body}>{item.title}</Text>
                      {bar}
                      <Text style={[styles.muted, styles.number]}>
                        {byValue
                          ? `${formatPrice(item.value)} · ${plural(item.units, 'piece', 'pieces')}`
                          : `${plural(item.units, 'piece', 'pieces')} · ${formatPrice(item.value)}`}
                      </Text>
                      {owedLine}
                    </View>
                  </View>
                )}
              </PressRow>
            </View>
          );
        })}
      </Panel>
      {list.length > FIRST_SHOWN && (
        showAll
          ? <ShowMore label={`Show the top ${FIRST_SHOWN} only`} onPress={() => setShowAll(false)} />
          : <ShowMore label={`Show all ${list.length}`} onPress={() => setShowAll(true)} />
      )}
      {anyOwed && (
        <View style={styles.linkRow}>
          <TextButton label="See everything owed" icon="tag" onPress={() => router.push({ pathname: '/admin/products', params: { filter: 'owed' } })} />
        </View>
      )}
    </Section>
  );
}

// A thin bar showing how a product compares with the top one. It repeats the
// numbers next to it, so screen readers skip it.
function ShareBar({ share }: { share: number }) {
  const styles = useAdminStyles(createStyles);
  const { colors } = useAdminTheme();
  return (
    <View style={styles.shareTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.shareFill, { width: `${Math.max(2, Math.round(share * 100))}%`, backgroundColor: colors.chart }]} />
    </View>
  );
}

const createStyles = (colors: AdminPalette) => StyleSheet.create({
  ...createAdminStyles(colors),
  flex: { flex: 1, minWidth: 0 },
  right: { textAlign: 'right' },
  mutedText: { color: colors.textMuted },
  strongish: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.text },

  // Headline
  hero: { gap: 2, paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.lg },
  heroLabel: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.label },
  heroValue: { fontSize: 34, lineHeight: 42, fontWeight: '800', color: colors.text, letterSpacing: -0.6 },
  smallRow: { flexDirection: 'row' },
  smallColumn: { flex: 1, minWidth: 0, gap: 2, paddingVertical: 14, paddingHorizontal: space.lg },
  smallLine: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.md, paddingHorizontal: space.lg },
  borderLeft: { borderLeftWidth: 1, borderLeftColor: colors.border },
  borderTop: { borderTopWidth: 1, borderTopColor: colors.border },
  smallLabel: { fontSize: 14, lineHeight: 20, color: colors.label },
  smallValue: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.text },
  smallNote: { fontSize: 13, lineHeight: 18, color: colors.textMuted },

  // Chart
  readout: { minHeight: 48, justifyContent: 'center', marginBottom: space.md },
  chartRow: { flexDirection: 'row', height: PLOT_HEIGHT, marginTop: space.sm },
  axis: { width: AXIS_WIDTH, height: PLOT_HEIGHT },
  axisText: {
    position: 'absolute', right: space.sm, fontSize: 12, lineHeight: 18, color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  plot: { flex: 1, height: PLOT_HEIGHT },
  gridline: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth || 1, backgroundColor: colors.border },
  baseline: { height: 1, backgroundColor: colors.borderStrong },
  bars: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row', alignItems: 'flex-end' },
  // The whole column is the touch target, not just the bar
  slot: { flex: 1, height: PLOT_HEIGHT, alignItems: 'center', justifyContent: 'flex-end', borderTopLeftRadius: radius.sm, borderTopRightRadius: radius.sm },
  slotChosen: { backgroundColor: colors.surfaceMuted },
  slotPressed: { opacity: 0.8 },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  dates: { height: 26, marginTop: 6 },
  dateText: {
    position: 'absolute', top: 0, width: LABEL_WIDTH, textAlign: 'center', fontSize: 12, lineHeight: 18,
    color: colors.textMuted, fontVariant: ['tabular-nums'],
  },

  // Tables and rows
  tableRow: { paddingHorizontal: space.lg, paddingVertical: space.md },
  lineBetween: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  staticRow: { minHeight: 56, justifyContent: 'center', paddingVertical: space.md, paddingLeft: space.lg, paddingRight: space.lg + 20 + space.md },
  statusLabel: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, color: colors.text },
  statusNumbers: { alignItems: 'flex-end' },

  // Best sellers
  bestRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  bestText: { gap: 6 },
  rank: { width: 22, fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.textMuted },
  shareTrack: { height: 6, borderRadius: 3, backgroundColor: colors.neutralSoft, overflow: 'hidden', maxWidth: 360 },
  shareFill: { height: 6, borderRadius: 3 },
  linkRow: { flexDirection: 'row' },
});

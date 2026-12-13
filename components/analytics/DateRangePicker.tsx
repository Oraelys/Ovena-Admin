import { FontFamily, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/context/ThemeContext";
import { useSheetAnimation } from "@/hooks/useSheetAnimation";
import { dayLabel, parseDayKey, toDayKey } from "@/utils/analytics";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a: Date | null, b: Date | null) =>
  !!a && !!b && a.getTime() === b.getTime();

interface Props {
  visible: boolean;
  initialStart?: string;
  initialEnd?: string;
  onApply: (start: string, end: string) => void;
  onClose: () => void;
}

export function DateRangePicker({
  visible,
  initialStart,
  initialEnd,
  onApply,
  onClose,
}: Props) {
  const { colors, isDark } = useTheme();
  const { mounted, translateY, backdropOp } = useSheetAnimation(visible);

  const today = useMemo(() => startOfDay(new Date()), [visible]);
  const [cursor, setCursor] = useState({
    y: today.getFullYear(),
    m: today.getMonth(),
  });
  const [start, setStart] = useState<Date | null>(null);
  const [end, setEnd] = useState<Date | null>(null);

  useEffect(() => {
    if (!visible) return;
    const s = initialStart ? parseDayKey(initialStart) : null;
    const e = initialEnd ? parseDayKey(initialEnd) : null;
    setStart(s);
    setEnd(e);
    const ref = e ?? s ?? today;
    setCursor({ y: ref.getFullYear(), m: ref.getMonth() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1).getDay();
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const out: (Date | null)[] = Array(first).fill(null);
    for (let d = 1; d <= daysInMonth; d++)
      out.push(new Date(cursor.y, cursor.m, d));
    return out;
  }, [cursor]);

  const canNext =
    cursor.y * 12 + cursor.m < today.getFullYear() * 12 + today.getMonth();
  const shiftMonth = (delta: number) =>
    setCursor((c) => {
      const t = c.y * 12 + c.m + delta;
      return { y: Math.floor(t / 12), m: t % 12 };
    });

  const pick = (d: Date) => {
    if (d > today) return;
    if (!start || (start && end)) {
      setStart(d);
      setEnd(null);
    } else if (d < start) setStart(d);
    else setEnd(d);
  };

  const preset = (days: number) => {
    const s = new Date(today);
    s.setDate(s.getDate() - (days - 1));
    setStart(s);
    setEnd(today);
    setCursor({ y: today.getFullYear(), m: today.getMonth() });
  };
  const thisMonth = () => {
    setStart(new Date(today.getFullYear(), today.getMonth(), 1));
    setEnd(today);
    setCursor({ y: today.getFullYear(), m: today.getMonth() });
  };

  if (!mounted) return null;

  const cardBg = isDark ? "#1b1b1e" : colors.surfaceContainerLow;
  const summary = !start
    ? "Select a start date"
    : !end
      ? `${dayLabel(toDayKey(start))} → pick an end date`
      : sameDay(start, end)
        ? dayLabel(toDayKey(start))
        : `${dayLabel(toDayKey(start))} – ${dayLabel(toDayKey(end))}`;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents={visible ? "auto" : "none"}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOp }]}
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: cardBg,
              borderColor: isDark ? "rgba(255,255,255,0.08)" : colors.border,
              transform: [{ translateY }],
            },
          ]}
        >
          <View
            style={[styles.handle, { backgroundColor: colors.outlineVariant }]}
          />

          <Text style={[styles.title, { color: colors.onSurface }]}>
            Select date range
          </Text>
          <Text
            style={[
              styles.summary,
              {
                color: start
                  ? colors.primaryContainer
                  : colors.onSurfaceVariant,
              },
            ]}
          >
            {summary}
          </Text>

          {/* presets */}
          <View style={styles.presetRow}>
            {[
              { label: "Last 7 days", onPress: () => preset(7) },
              { label: "Last 30 days", onPress: () => preset(30) },
              { label: "This month", onPress: thisMonth },
            ].map((p) => (
              <Pressable
                key={p.label}
                onPress={p.onPress}
                style={[
                  styles.preset,
                  {
                    borderColor: colors.border,
                    backgroundColor: colors.surfaceContainer,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.presetText,
                    { color: colors.onSurfaceVariant },
                  ]}
                >
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* month nav */}
          <View style={styles.monthRow}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              hitSlop={10}
              style={styles.navBtn}
            >
              <Ionicons
                name="chevron-back"
                size={20}
                color={colors.onSurface}
              />
            </Pressable>
            <Text style={[styles.monthLabel, { color: colors.onSurface }]}>
              {MONTH_NAMES[cursor.m]} {cursor.y}
            </Text>
            <Pressable
              onPress={() => canNext && shiftMonth(1)}
              hitSlop={10}
              style={[styles.navBtn, { opacity: canNext ? 1 : 0.25 }]}
            >
              <Ionicons
                name="chevron-forward"
                size={20}
                color={colors.onSurface}
              />
            </Pressable>
          </View>

          {/* weekday header */}
          <View style={styles.weekRow}>
            {WEEKDAYS.map((w, i) => (
              <Text
                key={i}
                style={[styles.weekday, { color: colors.onSurfaceVariant }]}
              >
                {w}
              </Text>
            ))}
          </View>

          {/* days */}
          <View style={styles.grid}>
            {cells.map((d, i) => {
              if (!d) return <View key={`e${i}`} style={styles.cell} />;
              const disabled = d > today;
              const isStart = sameDay(d, start);
              const isEnd = sameDay(d, end);
              const inRange = !!start && !!end && d > start && d < end;
              const selected = isStart || isEnd;
              return (
                <Pressable
                  key={d.getTime()}
                  disabled={disabled}
                  onPress={() => pick(d)}
                  style={[
                    styles.cell,
                    inRange && {
                      backgroundColor: colors.primaryContainer + "22",
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      selected && { backgroundColor: colors.primaryContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        {
                          color: selected
                            ? colors.onPrimaryContainer
                            : disabled
                              ? colors.onSurfaceVariant + "55"
                              : colors.onSurface,
                          fontWeight: selected ? "800" : "500",
                        },
                      ]}
                    >
                      {d.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* actions */}
          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              style={[styles.cancelBtn, { borderColor: colors.border }]}
            >
              <Text
                style={[styles.cancelText, { color: colors.onSurfaceVariant }]}
              >
                Cancel
              </Text>
            </Pressable>
            <Pressable
              disabled={!start}
              onPress={() =>
                start && onApply(toDayKey(start), toDayKey(end ?? start))
              }
              style={[
                styles.applyBtn,
                {
                  backgroundColor: colors.primaryContainer,
                  opacity: start ? 1 : 0.4,
                },
              ]}
            >
              <Text
                style={[styles.applyText, { color: colors.onPrimaryContainer }]}
              >
                Apply
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.60)",
  },
  sheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: Spacing.lg,
    paddingBottom: Platform.OS === "ios" ? 36 : Spacing.xl,
    gap: Spacing.sm,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: Spacing.xs,
  },
  title: {
    fontFamily: FontFamily.heading,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  summary: { fontFamily: FontFamily.mono, fontSize: 12, fontWeight: "600" },
  presetRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
    marginVertical: 4,
  },
  preset: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  presetText: { fontFamily: FontFamily.mono, fontSize: 11, fontWeight: "600" },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  navBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  monthLabel: {
    fontFamily: FontFamily.heading,
    fontSize: 16,
    fontWeight: "700",
  },
  weekRow: { flexDirection: "row" },
  weekday: {
    width: "14.2857%",
    textAlign: "center",
    fontFamily: FontFamily.mono,
    fontSize: 11,
    fontWeight: "600",
  },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: {
    width: "14.2857%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCircle: {
    width: "86%",
    aspectRatio: 1,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  dayText: { fontFamily: FontFamily.body, fontSize: 14 },
  actions: { flexDirection: "row", gap: Spacing.sm, marginTop: Spacing.sm },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: { fontFamily: FontFamily.body, fontSize: 14, fontWeight: "600" },
  applyBtn: {
    flex: 1,
    height: 48,
    borderRadius: Radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: {
    fontFamily: FontFamily.heading,
    fontSize: 14,
    fontWeight: "700",
  },
});

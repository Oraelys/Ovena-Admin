import { Skeleton } from "@/components/Skeleton";
import { Radius, Spacing } from "@/constants/theme";
import { StyleSheet, View } from "react-native";

export function RowSkeleton() {
  return (
    <View style={styles.row}>
      <Skeleton width={56} height={56} borderRadius={Radius.xl} />
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="60%" height={14} />
        <Skeleton width="85%" height={11} />
      </View>
      <View style={{ alignItems: "flex-end", gap: 8 }}>
        <Skeleton width={56} height={14} />
        <Skeleton width={40} height={10} />
      </View>
    </View>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View>
      {Array.from({ length: rows }).map((_, i) => (
        <RowSkeleton key={i} />
      ))}
    </View>
  );
}

export function MetricGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} width="47%" height={92} borderRadius={Radius.md} />
      ))}
    </View>
  );
}

export function DonutSkeleton({ size = 260 }: { size?: number }) {
  return (
    <View style={{ alignItems: "center", gap: Spacing.lg, width: "100%" }}>
      <Skeleton width={size * 0.8} height={size * 0.8} borderRadius={size} />
      <View style={styles.legend}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} width="46%" height={28} borderRadius={8} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.sm },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    width: "100%",
  },
});

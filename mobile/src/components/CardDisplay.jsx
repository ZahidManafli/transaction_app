import { useMemo } from "react";
import { View, Text, StyleSheet } from "react-native";
import Icon from "./ui/Icon";
import Button from "./ui/Button";
import { colors, spacing, radius, fontSize, type, shadow } from "../styles/theme";

const formatMonthLabel = (monthKey) => {
  const [year, month] = monthKey.split("-");
  const date = new Date(Number(year), parseInt(month, 10) - 1);
  return date.toLocaleString("default", { month: "short" }) + " " + year;
};

const CATEGORY_ICONS = {
  Markets: "cart-outline",
  Transfers: "swap-horizontal-outline",
  Parking: "car-outline",
  Salary: "briefcase-outline",
  Kredit: "card-outline",
  Enjoyment: "happy-outline",
  Other: "ellipsis-horizontal-outline",
};

function ProgressBar({ percent, color }) {
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${Math.min(Math.max(percent, 0), 100)}%`, backgroundColor: color }]} />
    </View>
  );
}

function StatusCard({ icon, iconBg, iconColor, title, rows, children }) {
  return (
    <View style={styles.statusCard}>
      <View style={styles.statusHeader}>
        <View style={[styles.statusIconWrap, { backgroundColor: iconBg }]}>
          <Icon name={icon} size={16} color={iconColor} />
        </View>
        <Text style={styles.statusTitle}>{title}</Text>
      </View>
      {rows}
      {children}
    </View>
  );
}

export default function CardDisplay({
  card,
  onManageLimits,
  onManageCategoryLimits,
  onManagePlans,
  onManageWishes,
  transactions = [],
}) {
  const lastFourDigits = card.cardNumber.replace(/\s/g, "").slice(-4);
  const formattedBalance = Number(card.amount).toFixed(2);

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const currentLimit = card.limits?.find((l) => l.month === currentMonthKey);
  const currentPlan = card.plans?.find((p) => p.month === currentMonthKey);
  const currentCategoryLimits = card.categoryLimits?.filter((l) => l.month === currentMonthKey) || [];

  const currentMonthSpending = transactions
    .filter((t) => {
      if (t.type !== "cost") return false;
      if (!t.isAffect) return false;
      const tDate = new Date(t.date);
      const tMonthKey = `${tDate.getFullYear()}-${String(tDate.getMonth() + 1).padStart(2, "0")}`;
      return tMonthKey === currentMonthKey;
    })
    .reduce((sum, t) => sum + t.amount, 0);

  const currentBalance = Number(card.amount) || 0;

  const activeWishes = useMemo(() => {
    if (!card.wishes || card.wishes.length === 0) return [];
    const currentMonthDate = new Date(now.getFullYear(), now.getMonth(), 1);

    return card.wishes
      .filter((wish) => {
        const [year, month] = wish.month.split("-").map(Number);
        const wishMonthDate = new Date(year, month - 1, 1);
        return wishMonthDate >= currentMonthDate;
      })
      .sort((a, b) => {
        const [yearA, monthA] = a.month.split("-").map(Number);
        const [yearB, monthB] = b.month.split("-").map(Number);
        return new Date(yearA, monthA - 1, 1) - new Date(yearB, monthB - 1, 1);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.wishes]);

  const limitColor =
    currentLimit && currentMonthSpending >= currentLimit.amount
      ? colors.red600
      : currentLimit && currentMonthSpending >= currentLimit.amount * 0.8
      ? colors.yellow600
      : colors.green600;

  const planColor =
    currentPlan && currentBalance < currentPlan.amount
      ? colors.red600
      : currentPlan && currentBalance < currentPlan.amount * 1.1
      ? colors.yellow600
      : colors.green600;

  const safeToSpend = useMemo(() => {
    const planReserve = currentPlan ? currentPlan.amount : 0;

    const scheduledTx = transactions
      .filter((t) => t.scheduled === true && t.isAffect === false)
      .map((t) => ({ ...t, _date: new Date(t.date) }))
      .filter((t) => t._date > now)
      .sort((a, b) => a._date - b._date);

    const nextIncome = scheduledTx.find((t) => t.type === "revenue");
    const horizonEnd = nextIncome ? nextIncome._date : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const daysUntilHorizon = Math.max(1, Math.ceil((horizonEnd - now) / (1000 * 60 * 60 * 24)));

    const upcomingCosts = scheduledTx
      .filter((t) => t.type === "cost" && t._date <= horizonEnd)
      .reduce((sum, t) => sum + t.amount, 0);

    let safeToSpendTotal = Math.max(0, currentBalance - planReserve - upcomingCosts);
    let limitedByLimit = false;

    if (currentLimit) {
      const daysLeftInMonth = Math.max(
        1,
        Math.ceil((new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59) - now) / (1000 * 60 * 60 * 24))
      );
      const remainingLimitRoom = Math.max(0, currentLimit.amount - currentMonthSpending);
      const limitPerDay = remainingLimitRoom / daysLeftInMonth;
      const balancePerDayWithinMonth = safeToSpendTotal / daysUntilHorizon;
      if (limitPerDay < balancePerDayWithinMonth) {
        safeToSpendTotal = Math.min(safeToSpendTotal, remainingLimitRoom);
        limitedByLimit = true;
      }
    }

    const safeToSpendPerDay = safeToSpendTotal / daysUntilHorizon;

    return { safeToSpendTotal, safeToSpendPerDay, daysUntilHorizon, horizonEnd, hasNextIncome: !!nextIncome, limitedByLimit };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.amount, card.plans, card.limits, transactions]);

  const safeColor =
    safeToSpend.safeToSpendTotal <= 0
      ? colors.red600
      : safeToSpend.safeToSpendPerDay < 10
      ? colors.yellow600
      : colors.green600;

  return (
    <View style={styles.container}>
      {/* CARD */}
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <View style={styles.chip} />
          <Text style={styles.cardLogo}>VISA</Text>
        </View>

        <Text style={styles.cardNumber}>
          <Text style={styles.cardDots}>{"••••  "}</Text>
          <Text style={styles.cardDots}>{"••••  "}</Text>
          <Text style={styles.cardDots}>{"••••  "}</Text>
          {lastFourDigits}
        </Text>

        <View style={styles.cardBottomRow}>
          <View>
            <Text style={styles.cardBalanceLabel}>Available balance</Text>
            <Text style={styles.cardBalance}>
              {formattedBalance} <Text style={styles.cardBalanceCurrency}>₼</Text>
            </Text>
          </View>
        </View>
      </View>

      <View style={[styles.safeToSpendCard, { borderColor: safeColor }]}>
        <View style={styles.safeToSpendHeaderRow}>
          <Icon name="wallet-outline" size={16} color={safeColor} />
          <Text style={styles.safeToSpendLabel}>Safe to spend today</Text>
        </View>
        <Text style={[styles.safeToSpendAmount, { color: safeColor }]}>
          {safeToSpend.safeToSpendPerDay.toFixed(2)} ₼<Text style={styles.safeToSpendPerDay}>/day</Text>
        </Text>
        <Text style={styles.safeToSpendSub}>
          {safeToSpend.safeToSpendTotal.toFixed(2)} ₼ total{" "}
          {safeToSpend.hasNextIncome
            ? `until your next scheduled income on ${safeToSpend.horizonEnd.toLocaleDateString("default", { month: "short", day: "numeric" })}`
            : "until the end of this month"}
        </Text>
        {safeToSpend.limitedByLimit && (
          <Text style={styles.safeToSpendNote}>
            <Icon name="information-circle" size={12} color={colors.textSecondary} /> Limited by your monthly spending limit
          </Text>
        )}
      </View>

      {!!currentLimit && (
        <StatusCard
          icon="speedometer-outline"
          iconBg={colors.red50}
          iconColor={colors.red600}
          title={`${formatMonthLabel(currentMonthKey)} spending limit`}
          rows={
            <>
              <View style={styles.statusRow}>
                <Text style={styles.statusLabel}>Spent</Text>
                <Text style={[styles.statusValue, { color: limitColor }]}>
                  {currentMonthSpending.toFixed(2)} / {currentLimit.amount.toFixed(2)} ₼
                </Text>
              </View>
              <ProgressBar percent={(currentMonthSpending / currentLimit.amount) * 100} color={limitColor} />
            </>
          }
        >
          {currentMonthSpending >= currentLimit.amount && (
            <Text style={styles.warningText}>
              <Icon name="alert-circle" size={12} color={colors.red600} /> Limit exceeded
            </Text>
          )}
        </StatusCard>
      )}

      {!!currentPlan && (
        <StatusCard
          icon="trending-up-outline"
          iconBg={colors.blue50}
          iconColor={colors.blue600}
          title={`${formatMonthLabel(currentMonthKey)} savings plan`}
          rows={
            <>
              <View style={styles.statusRow}>
                <Text style={styles.statusLabel}>Balance</Text>
                <Text style={[styles.statusValue, { color: planColor }]}>
                  {currentBalance.toFixed(2)} / {currentPlan.amount.toFixed(2)} ₼
                </Text>
              </View>
              <ProgressBar percent={(currentBalance / currentPlan.amount) * 100} color={planColor} />
            </>
          }
        >
          {currentBalance < currentPlan.amount && (
            <Text style={styles.warningText}>
              <Icon name="alert-circle" size={12} color={colors.red600} /> Below plan minimum
            </Text>
          )}
        </StatusCard>
      )}

      {currentCategoryLimits.map((categoryLimit) => {
        const categorySpending = transactions
          .filter((t) => {
            if (t.type !== "cost" || t.category !== categoryLimit.category) return false;
            if (!t.isAffect) return false;
            const tDate = new Date(t.date);
            const tMonthKey = `${tDate.getFullYear()}-${String(tDate.getMonth() + 1).padStart(2, "0")}`;
            return tMonthKey === currentMonthKey;
          })
          .reduce((sum, t) => sum + t.amount, 0);

        const categoryColor =
          categorySpending >= categoryLimit.amount
            ? colors.red600
            : categorySpending >= categoryLimit.amount * 0.8
            ? colors.yellow600
            : colors.green600;

        return (
          <StatusCard
            key={`${categoryLimit.month}-${categoryLimit.category}`}
            icon={CATEGORY_ICONS[categoryLimit.category] || "pricetag-outline"}
            iconBg={colors.red50}
            iconColor={colors.red600}
            title={`${categoryLimit.category} limit · ${formatMonthLabel(currentMonthKey)}`}
            rows={
              <>
                <View style={styles.statusRow}>
                  <Text style={styles.statusLabel}>Spent</Text>
                  <Text style={[styles.statusValue, { color: categoryColor }]}>
                    {categorySpending.toFixed(2)} / {categoryLimit.amount.toFixed(2)} ₼
                  </Text>
                </View>
                <ProgressBar percent={(categorySpending / categoryLimit.amount) * 100} color={categoryColor} />
              </>
            }
          >
            {categorySpending >= categoryLimit.amount && (
              <Text style={styles.warningText}>
                <Icon name="alert-circle" size={12} color={colors.red600} /> Limit exceeded
              </Text>
            )}
          </StatusCard>
        );
      })}

      {activeWishes.map((wish) => {
        const progress = Math.min((currentBalance / wish.targetAmount) * 100, 100);
        const remaining = Math.max(wish.targetAmount - currentBalance, 0);
        const isAchieved = currentBalance >= wish.targetAmount;
        const wishColor = isAchieved ? colors.green600 : progress >= 80 ? colors.yellow600 : colors.purple500;

        return (
          <StatusCard
            key={wish.month}
            icon="star-outline"
            iconBg={colors.purple50}
            iconColor={colors.purple600}
            title={`Wish · ${formatMonthLabel(wish.month)}`}
            rows={
              <>
                <View style={styles.statusRow}>
                  <Text style={styles.statusLabel}>Progress</Text>
                  <Text style={[styles.statusValue, { color: wishColor }]}>
                    {currentBalance.toFixed(2)} / {wish.targetAmount.toFixed(2)} ₼
                  </Text>
                </View>
                <ProgressBar percent={progress} color={wishColor} />
              </>
            }
          >
            {isAchieved ? (
              <Text style={[styles.warningText, { color: colors.green600 }]}>
                <Icon name="checkmark-circle" size={12} color={colors.green600} /> Wish achieved
              </Text>
            ) : (
              <Text style={styles.helperText}>{remaining.toFixed(2)} ₼ remaining to reach your wish</Text>
            )}
          </StatusCard>
        );
      })}

      <View style={styles.manageButtons}>
        <View style={styles.manageRow}>
          {!!onManageLimits && (
            <View style={{ flex: 1 }}>
              <Button label="Limits" icon="speedometer-outline" variant="outline" size="sm" onPress={onManageLimits} />
            </View>
          )}
          {!!onManagePlans && (
            <View style={{ flex: 1 }}>
              <Button label="Plans" icon="trending-up-outline" variant="outline" size="sm" onPress={onManagePlans} />
            </View>
          )}
        </View>
        {!!onManageCategoryLimits && (
          <Button
            label="Category Limits"
            icon="pie-chart-outline"
            variant="outline"
            size="sm"
            onPress={onManageCategoryLimits}
          />
        )}
        {!!onManageWishes && (
          <Button label="Manage Wishes" icon="star-outline" variant="outline" size="sm" onPress={onManageWishes} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.xl, gap: spacing.md },
  card: {
    width: "100%",
    borderRadius: radius["2xl"],
    backgroundColor: colors.gray900,
    padding: spacing.xl,
    overflow: "hidden",
    justifyContent: "space-between",
    minHeight: 180,
    ...shadow.md,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  chip: {
    width: 38,
    height: 28,
    borderRadius: 6,
    backgroundColor: "#d4af6a",
    opacity: 0.9,
  },
  cardLogo: {
    color: colors.white,
    fontSize: fontSize.md,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  cardNumber: {
    color: colors.white,
    fontSize: fontSize.lg,
    fontWeight: "600",
    letterSpacing: 2,
    marginTop: spacing.lg,
  },
  cardDots: {
    opacity: 0.6,
    letterSpacing: 1,
  },
  cardBottomRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: spacing.lg,
  },
  cardBalanceLabel: {
    color: "rgba(255,255,255,0.55)",
    fontSize: fontSize.xs,
    marginBottom: 2,
    fontWeight: "500",
  },
  cardBalance: {
    color: colors.white,
    fontSize: 30,
    fontWeight: "700",
  },
  cardBalanceCurrency: {
    fontSize: fontSize.lg,
    fontWeight: "600",
    color: "rgba(255,255,255,0.85)",
  },
  safeToSpendCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 2,
    padding: spacing.md,
  },
  safeToSpendHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  safeToSpendLabel: {
    ...type.label,
    color: colors.textSecondary,
    textTransform: "none",
  },
  safeToSpendAmount: {
    fontSize: 28,
    fontWeight: "800",
  },
  safeToSpendPerDay: {
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  safeToSpendSub: {
    marginTop: 2,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  safeToSpendNote: {
    marginTop: spacing.xs,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  statusCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  statusHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  statusIconWrap: {
    width: 28,
    height: 28,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  statusTitle: {
    ...type.bodyMedium,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  statusLabel: { fontSize: fontSize.xs, color: colors.textSecondary },
  statusValue: { fontSize: fontSize.sm, fontWeight: "700" },
  progressTrack: {
    width: "100%",
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.gray200,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: radius.full,
  },
  warningText: {
    marginTop: spacing.xs,
    fontSize: fontSize.xs,
    color: colors.red600,
    fontWeight: "600",
  },
  helperText: {
    marginTop: spacing.xs,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  manageButtons: {
    gap: spacing.sm,
  },
  manageRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
});

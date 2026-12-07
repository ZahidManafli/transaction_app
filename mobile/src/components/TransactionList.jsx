import { useState, useMemo, useEffect, Fragment } from "react";
import {
  View,
  Text,
  Pressable,
  FlatList,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import Svg, { Line, Path, Circle, Text as SvgText } from "react-native-svg";
import Icon from "./ui/Icon";
import Button, { IconButton } from "./ui/Button";
import Sheet from "./ui/Sheet";
import { analyzeFinances, saveAnalysis, loadAnalysis, detectAnomalies } from "../services/mlAnalysis";
import { confirmAsync } from "../utils/confirm";
import { colors, spacing, radius, fontSize, type, shadow, ripple } from "../styles/theme";

const CURRENCY = "₼"; // ₼

const CATEGORY_STYLE = {
  Markets: { bg: colors.green100, fg: colors.green600, icon: "cart-outline" },
  Transfers: { bg: colors.red100, fg: colors.red600, icon: "swap-horizontal-outline" },
  Parking: { bg: colors.blue100, fg: colors.blue500, icon: "car-outline" },
  Salary: { bg: colors.yellow100, fg: colors.yellow600, icon: "cash-outline" },
  Kredit: { bg: colors.indigo100, fg: "#6366f1", icon: "card-outline" },
  Enjoyment: { bg: colors.purple100, fg: colors.purple500, icon: "game-controller-outline" },
};
const DEFAULT_CATEGORY_STYLE = { bg: colors.gray100, fg: colors.gray600, icon: "pricetag-outline" };

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function TransactionIcon({ category }) {
  const style = CATEGORY_STYLE[category] || DEFAULT_CATEGORY_STYLE;
  return (
    <View style={[styles.iconBox, { backgroundColor: style.bg }]}>
      <Icon name={style.icon} size={19} color={style.fg} />
    </View>
  );
}

// Generic bottom-sheet option picker (mirrors CardSelector.jsx's pattern)
function OptionPicker({ label, valueLabel, options, onSelect, isSelected }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.pickerBox, pressed && styles.pickerBoxPressed]}
        android_ripple={ripple()}
        onPress={() => setOpen(true)}
      >
        {!!label && <Text style={styles.pickerLabel}>{label}</Text>}
        <Text style={styles.pickerValue}>{valueLabel}</Text>
        <Icon name="chevron-down" size={16} color={colors.gray400} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={label ? label.replace(":", "") : "Select"} maxHeightPct="70%">
        <FlatList
          data={options}
          keyExtractor={(item) => String(item.value)}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.xs }}
          renderItem={({ item }) => {
            const selected = isSelected?.(item.value);
            return (
              <Pressable
                style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && styles.optionPressed]}
                android_ripple={ripple()}
                onPress={() => {
                  onSelect(item.value);
                  setOpen(false);
                }}
              >
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{item.label}</Text>
                {selected && <Icon name="checkmark-circle" size={18} color={colors.primary600} />}
              </Pressable>
            );
          }}
        />
      </Sheet>
    </>
  );
}

function TabButton({ label, active, activeColor, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      android_ripple={ripple()}
      style={({ pressed }) => [
        styles.tabButton,
        active && { backgroundColor: activeColor || colors.primary600, borderColor: activeColor || colors.primary600 },
        pressed && !active && styles.tabButtonPressed,
      ]}
    >
      <Text style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Checkbox({ checked, onPress }) {
  return (
    <Pressable onPress={onPress} android_ripple={ripple()} style={[styles.checkbox, checked && styles.checkboxChecked]}>
      {checked && <Icon name="checkmark" size={14} color={colors.white} />}
    </Pressable>
  );
}

export default function TransactionList({ transactions, onDeleteTransaction, currentCard, onToggleIncludeInExpected }) {
  const [filter, setFilter] = useState("all"); // "daily", "weekly", "monthly", "all"
  const [viewMode, setViewMode] = useState("list"); // "list" or "graph"
  const [transactionTab, setTransactionTab] = useState("current"); // "current", "scheduled", or "analysis"
  const [hoveredMonth, setHoveredMonth] = useState(null); // index of tapped month/point
  const [hoveredDay, setHoveredDay] = useState(null); // index of tapped day/point
  const [selectedMonth, setSelectedMonth] = useState("all"); // For scheduled tab monthly filter
  const [graphType, setGraphType] = useState("monthly"); // "monthly" or "daily"

  const now = new Date();
  const [dailyYear, setDailyYear] = useState(now.getFullYear());
  const [dailyMonth, setDailyMonth] = useState(now.getMonth() + 1); // 1-12

  // AI Analysis state
  const [analysisData, setAnalysisData] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [analysisViewMode, setAnalysisViewMode] = useState("list"); // "list" or "graph"

  // Load analysis from storage when switching to analysis tab
  useEffect(() => {
    if (transactionTab === "analysis") {
      loadAnalysis().then((stored) => {
        if (stored) setAnalysisData(stored);
      });
    }
  }, [transactionTab]);

  const { currentTransactions, scheduledTransactions } = useMemo(() => {
    const current = transactions.filter((tx) => tx.isAffect === true);
    const scheduled = transactions.filter((tx) => tx.scheduled === true && tx.isAffect === false);
    return { currentTransactions: current, scheduledTransactions: scheduled };
  }, [transactions]);

  const activeTransactions = transactionTab === "current" ? currentTransactions : scheduledTransactions;

  // Synchronous, cheap statistical check — doesn't need the "Analyze" button.
  const anomalies = useMemo(() => detectAnomalies(currentTransactions), [currentTransactions]);

  const scheduledMonths = useMemo(() => {
    const monthSet = new Set();
    scheduledTransactions.forEach((tx) => {
      const txDate = new Date(tx.date);
      const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
      monthSet.add(monthKey);
    });
    return Array.from(monthSet).sort();
  }, [scheduledTransactions]);

  const filteredTransactions = useMemo(() => {
    if (transactionTab === "scheduled") {
      if (selectedMonth === "all") return activeTransactions;
      return activeTransactions.filter((tx) => {
        const txDate = new Date(tx.date);
        const txMonthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
        return txMonthKey === selectedMonth;
      });
    }

    const transactionsToFilter = activeTransactions;
    if (filter === "all") return transactionsToFilter;

    const nowD = new Date();
    const todayStart = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate(), 0, 0, 0, 0);

    return transactionsToFilter.filter((tx) => {
      const txDate = new Date(tx.date);
      const txDateOnly = new Date(txDate.getFullYear(), txDate.getMonth(), txDate.getDate(), 0, 0, 0, 0);

      if (filter === "daily") {
        return txDateOnly.getTime() === todayStart.getTime();
      } else if (filter === "weekly") {
        const weekAgo = new Date(todayStart);
        weekAgo.setDate(weekAgo.getDate() - 7);
        return txDateOnly >= weekAgo;
      } else if (filter === "monthly") {
        const monthAgo = new Date(todayStart);
        monthAgo.setDate(monthAgo.getDate() - 30);
        return txDateOnly >= monthAgo;
      }
      return true;
    });
  }, [activeTransactions, filter, transactionTab, selectedMonth]);

  const totalRevenue = useMemo(() => {
    if (transactionTab === "scheduled") return 0;
    return filteredTransactions.reduce((sum, tx) => {
      if (tx.type === "revenue") return sum + tx.amount;
      return sum - tx.amount;
    }, 0);
  }, [filteredTransactions, transactionTab]);

  const formattedRevenue = totalRevenue.toFixed(2).replace(".", ",");

  const expectedRevenue = useMemo(() => {
    if (transactionTab !== "scheduled") return { revenue: 0, cost: 0, net: 0 };

    let transactionsToCalculate = scheduledTransactions;

    if (selectedMonth !== "all") {
      const [selectedYear, selectedMonthNum] = selectedMonth.split("-").map(Number);
      const selectedMonthDate = new Date(selectedYear, selectedMonthNum - 1, 1);

      transactionsToCalculate = scheduledTransactions.filter((tx) => {
        const txDate = new Date(tx.date);
        const txMonthDate = new Date(txDate.getFullYear(), txDate.getMonth(), 1);
        return txMonthDate <= selectedMonthDate;
      });
    }

    return transactionsToCalculate.reduce(
      (acc, tx) => {
        if (tx.includeInExpected !== false) {
          if (tx.type === "revenue") {
            acc.revenue += tx.amount;
          } else {
            acc.cost += tx.amount;
          }
          acc.net = acc.revenue - acc.cost;
        }
        return acc;
      },
      { revenue: 0, cost: 0, net: 0 }
    );
  }, [scheduledTransactions, transactionTab, selectedMonth]);

  const projectedBalance = useMemo(() => {
    if (!currentCard || transactionTab !== "scheduled") return null;
    const currentBalance = currentCard.amount || 0;
    return currentBalance + expectedRevenue.net;
  }, [currentCard, expectedRevenue.net, transactionTab]);

  function buildMonthlyData(txs) {
    const monthlyMap = new Map();

    txs.forEach((tx) => {
      const date = new Date(tx.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
      const monthName = date.toLocaleString("default", { month: "short" });
      const year = date.getFullYear();
      const monthLabel = `${monthName} ${year}`;

      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, { month: monthLabel, cost: 0, revenue: 0, netRevenue: 0 });
      }

      const monthData = monthlyMap.get(monthKey);
      if (tx.type === "cost") {
        monthData.cost += tx.amount;
      } else {
        monthData.revenue += tx.amount;
      }
    });

    monthlyMap.forEach((data) => {
      data.netRevenue = data.revenue - data.cost;
    });

    const sortedData = Array.from(monthlyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([, data]) => data);

    let runningTotal = 0;
    sortedData.forEach((data) => {
      runningTotal += data.netRevenue;
      data.totalRevenue = runningTotal;
    });

    return sortedData;
  }

  const monthlyData = useMemo(() => buildMonthlyData(currentTransactions), [currentTransactions]);
  const scheduledMonthlyData = useMemo(() => buildMonthlyData(scheduledTransactions), [scheduledTransactions]);

  const availableYears = useMemo(() => {
    const yearSet = new Set();
    const allTx = transactionTab === "current" ? currentTransactions : scheduledTransactions;
    allTx.forEach((tx) => {
      const date = new Date(tx.date);
      yearSet.add(date.getFullYear());
    });
    yearSet.add(new Date().getFullYear());
    return Array.from(yearSet).sort((a, b) => b - a);
  }, [currentTransactions, scheduledTransactions, transactionTab]);

  const dailyData = useMemo(() => {
    const dailyMap = new Map();
    const allTx = transactionTab === "current" ? currentTransactions : scheduledTransactions;

    const filteredTx = allTx.filter((tx) => {
      const date = new Date(tx.date);
      const matchesYearMonth = date.getFullYear() === dailyYear && date.getMonth() + 1 === dailyMonth;
      const isExcludedCategory = tx.category === "Salary" || tx.category === "Kredit";
      return matchesYearMonth && !isExcludedCategory;
    });

    const daysInMonth = new Date(dailyYear, dailyMonth, 0).getDate();

    for (let day = 1; day <= daysInMonth; day++) {
      dailyMap.set(day, { day, cost: 0, revenue: 0, netRevenue: 0 });
    }

    filteredTx.forEach((tx) => {
      const date = new Date(tx.date);
      const day = date.getDate();
      const dayData = dailyMap.get(day);
      if (dayData) {
        if (tx.type === "cost") {
          dayData.cost += tx.amount;
        } else {
          dayData.revenue += tx.amount;
        }
      }
    });

    dailyMap.forEach((data) => {
      data.netRevenue = data.revenue - data.cost;
    });

    return Array.from(dailyMap.values());
  }, [currentTransactions, scheduledTransactions, transactionTab, dailyYear, dailyMonth]);

  // Calendar heatmap data — unlike dailyData above, this includes ALL cost
  // categories (Salary/Kredit included) since the heatmap is about total daily
  // spending intensity for pattern-spotting, not discretionary cash flow.
  const heatmapData = useMemo(() => {
    const dayTotals = new Map();
    const daysInMonth = new Date(dailyYear, dailyMonth, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) dayTotals.set(day, 0);

    currentTransactions.forEach((tx) => {
      if (tx.type !== "cost") return;
      const date = new Date(tx.date);
      if (date.getFullYear() !== dailyYear || date.getMonth() + 1 !== dailyMonth) return;
      const day = date.getDate();
      dayTotals.set(day, (dayTotals.get(day) || 0) + tx.amount);
    });

    const firstWeekday = (new Date(dailyYear, dailyMonth - 1, 1).getDay() + 6) % 7; // Monday = 0
    const maxAmount = Math.max(0, ...Array.from(dayTotals.values()));

    return {
      days: Array.from(dayTotals.entries()).map(([day, amount]) => ({ day, amount })),
      firstWeekday,
      maxAmount,
    };
  }, [currentTransactions, dailyYear, dailyMonth]);

  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState(null);

  const activeMonthlyData = transactionTab === "current" ? monthlyData : scheduledMonthlyData;

  const formatTime = (dateString) => {
    try {
      const date = new Date(dateString);
      const hours = date.getHours().toString().padStart(2, "0");
      const minutes = date.getMinutes().toString().padStart(2, "0");
      return `${hours}:${minutes}`;
    } catch {
      return dateString.split(" ")[1] || "00:00";
    }
  };

  const formatDateWithTime = (dateString) => {
    try {
      const date = new Date(dateString);
      const day = date.getDate();
      const monthName = date.toLocaleString("default", { month: "long" });
      const time = formatTime(dateString);
      return `${day} ${monthName} ${time}`;
    } catch {
      return dateString;
    }
  };

  // ---- Monthly line chart (react-native-svg, tap-based tooltip) ----
  function renderMonthlyGraph(data) {
    if (data.length === 0) {
      return <Text style={styles.emptyText}>No data available for graph</Text>;
    }

    const allValues = data.flatMap((d) => [d.cost, d.revenue, d.netRevenue, d.totalRevenue]);
    const maxValue = Math.max(...allValues, 1);
    const minValue = Math.min(...allValues, 0);
    const valueRange = maxValue - minValue || 1;

    const graphHeight = 300;
    const graphWidth = Math.max(400, data.length * 80);
    const padding = 50;
    const chartHeight = graphHeight - padding * 2;
    const chartWidth = graphWidth - padding * 2;

    const getYPosition = (value) => {
      const normalizedValue = (value - minValue) / valueRange;
      return padding + chartHeight - normalizedValue * chartHeight;
    };

    const seriesKeys = ["cost", "revenue", "netRevenue", "totalRevenue"];
    const seriesColor = {
      cost: colors.red600,
      revenue: colors.yellow500,
      netRevenue: colors.blue600,
      totalRevenue: colors.green600,
    };

    const points = {};
    seriesKeys.forEach((key) => {
      points[key] = data.map((d, i) => ({
        x: padding + (i / (data.length - 1 || 1)) * chartWidth,
        y: getYPosition(d[key]),
      }));
    });

    const pathFor = (key) =>
      points[key].map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

    return (
      <View style={styles.graphWrap}>
        <View style={styles.legendRow}>
          <LegendDot color={colors.red600} label="Spending" />
          <LegendDot color={colors.yellow500} label="Money Added" />
          <LegendDot color={colors.blue600} label="Net Revenue" />
          <LegendDot color={colors.green600} label="Total Revenue" />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ width: graphWidth, height: graphHeight }}>
            <Svg width={graphWidth} height={graphHeight}>
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padding + chartHeight - ratio * chartHeight;
                return (
                  <Line key={ratio} x1={padding} y1={y} x2={padding + chartWidth} y2={y} stroke={colors.gray200} strokeWidth="1" />
                );
              })}

              {seriesKeys.map((key) => (
                <Path key={key} d={pathFor(key)} fill="none" stroke={seriesColor[key]} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {minValue < 0 && (
                <Line
                  x1={padding}
                  y1={getYPosition(0)}
                  x2={padding + chartWidth}
                  y2={getYPosition(0)}
                  stroke={colors.gray400}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              )}

              {seriesKeys.map((key) =>
                points[key].map((point, i) => (
                  <Circle
                    key={`${key}-touch-${i}`}
                    cx={point.x}
                    cy={point.y}
                    r={14}
                    fill={seriesColor[key]}
                    fillOpacity={0.01}
                    onPress={() => setHoveredMonth(hoveredMonth === i ? null : i)}
                  />
                ))
              )}
              {seriesKeys.map((key) =>
                points[key].map((point, i) => (
                  <Circle key={`${key}-dot-${i}`} cx={point.x} cy={point.y} r={5} fill={seriesColor[key]} />
                ))
              )}

              {data.map((d, i) => {
                const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
                return (
                  <SvgText key={i} x={x} y={graphHeight - 10} textAnchor="middle" fontSize="10" fill={colors.gray500}>
                    {d.month}
                  </SvgText>
                );
              })}

              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const value = minValue + valueRange * ratio;
                const y = getYPosition(value);
                return (
                  <SvgText key={ratio} x={padding - 5} y={y + 4} textAnchor="end" fontSize="10" fill={colors.gray500}>
                    {value.toFixed(0)}
                  </SvgText>
                );
              })}
            </Svg>

            {hoveredMonth !== null && data[hoveredMonth] && (
              <PointTooltip
                x={padding + (hoveredMonth / (data.length - 1 || 1)) * chartWidth}
                title={data[hoveredMonth].month}
                rows={[
                  { label: "Spending:", value: `${data[hoveredMonth].cost.toFixed(2)} ${CURRENCY}`, color: colors.red500 },
                  { label: "Money Added:", value: `${data[hoveredMonth].revenue.toFixed(2)} ${CURRENCY}`, color: colors.yellow500 },
                  {
                    label: "Net Revenue:",
                    value: `${data[hoveredMonth].netRevenue.toFixed(2)} ${CURRENCY}`,
                    color: data[hoveredMonth].netRevenue >= 0 ? colors.green600 : colors.red500,
                  },
                  {
                    label: "Total Revenue:",
                    value: `${data[hoveredMonth].totalRevenue.toFixed(2)} ${CURRENCY}`,
                    color: data[hoveredMonth].totalRevenue >= 0 ? colors.green600 : colors.red500,
                    bold: true,
                  },
                ]}
                onClose={() => setHoveredMonth(null)}
              />
            )}
          </View>
        </ScrollView>

        <View style={styles.monthlyCardsGrid}>
          {data.map((d, i) => (
            <View key={i} style={styles.monthlyCard}>
              <Text style={styles.monthlyCardTitle}>{d.month}</Text>
              <Text style={[styles.monthlyCardLine, { color: colors.red600 }]}>Spending: {d.cost.toFixed(2)} {CURRENCY}</Text>
              <Text style={[styles.monthlyCardLine, { color: colors.yellow600 }]}>Money Added: {d.revenue.toFixed(2)} {CURRENCY}</Text>
              <Text style={[styles.monthlyCardLine, { color: d.netRevenue >= 0 ? colors.green600 : colors.red600 }]}>
                Net Revenue: {d.netRevenue.toFixed(2)} {CURRENCY}
              </Text>
              <Text style={[styles.monthlyCardLine, { fontWeight: "700", color: d.totalRevenue >= 0 ? colors.green600 : colors.red600 }]}>
                Total Revenue: {d.totalRevenue.toFixed(2)} {CURRENCY}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  }

  // ---- Daily line chart ----
  function renderDailyGraph() {
    const hasData = dailyData.some((d) => d.cost > 0 || d.revenue > 0);

    if (!hasData) {
      return (
        <Text style={styles.emptyText}>
          No data available for {MONTH_NAMES[dailyMonth - 1]} {dailyYear} (excluding Salary and Kredit)
        </Text>
      );
    }

    const allValues = dailyData.flatMap((d) => [d.cost, d.revenue, d.netRevenue]);
    const maxValue = Math.max(...allValues, 1);
    const minValue = Math.min(...allValues, 0);
    const valueRange = maxValue - minValue || 1;

    const graphHeight = 300;
    const graphWidth = Math.max(600, dailyData.length * 25);
    const padding = 50;
    const chartHeight = graphHeight - padding * 2;
    const chartWidth = graphWidth - padding * 2;

    const getYPosition = (value) => {
      const normalizedValue = (value - minValue) / valueRange;
      return padding + chartHeight - normalizedValue * chartHeight;
    };

    const seriesKeys = ["cost", "revenue", "netRevenue"];
    const seriesColor = { cost: colors.red600, revenue: colors.yellow500, netRevenue: colors.blue600 };

    const points = {};
    seriesKeys.forEach((key) => {
      points[key] = dailyData.map((d, i) => ({
        x: padding + (i / (dailyData.length - 1 || 1)) * chartWidth,
        y: getYPosition(d[key]),
      }));
    });

    const pathFor = (key) => points[key].map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

    return (
      <View style={styles.graphWrap}>
        <View style={styles.legendRow}>
          <LegendDot color={colors.red600} label="Spending" />
          <LegendDot color={colors.yellow500} label="Money Added" />
          <LegendDot color={colors.blue600} label="Net Revenue" />
        </View>
        <Text style={styles.noteText}>Note: Salary and Kredit transactions are excluded from this view</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={{ width: graphWidth, height: graphHeight }}>
            <Svg width={graphWidth} height={graphHeight}>
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padding + chartHeight - ratio * chartHeight;
                return <Line key={ratio} x1={padding} y1={y} x2={padding + chartWidth} y2={y} stroke={colors.gray200} strokeWidth="1" />;
              })}

              {seriesKeys.map((key) => (
                <Path key={key} d={pathFor(key)} fill="none" stroke={seriesColor[key]} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              ))}

              {minValue < 0 && (
                <Line
                  x1={padding}
                  y1={getYPosition(0)}
                  x2={padding + chartWidth}
                  y2={getYPosition(0)}
                  stroke={colors.gray400}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              )}

              {seriesKeys.map((key) =>
                points[key].map((point, i) => (
                  <Circle key={`${key}-touch-${i}`} cx={point.x} cy={point.y} r={14} fill={seriesColor[key]} fillOpacity={0.01} onPress={() => setHoveredDay(hoveredDay === i ? null : i)} />
                ))
              )}
              {seriesKeys.map((key) =>
                points[key].map((point, i) => <Circle key={`${key}-dot-${i}`} cx={point.x} cy={point.y} r={4} fill={seriesColor[key]} />)
              )}

              {dailyData.map((d, i) => {
                if (i % 5 === 0 || i === dailyData.length - 1) {
                  const x = padding + (i / (dailyData.length - 1 || 1)) * chartWidth;
                  return (
                    <SvgText key={i} x={x} y={graphHeight - 10} textAnchor="middle" fontSize="10" fill={colors.gray500}>
                      {d.day}
                    </SvgText>
                  );
                }
                return null;
              })}

              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const value = minValue + valueRange * ratio;
                const y = getYPosition(value);
                return (
                  <SvgText key={ratio} x={padding - 5} y={y + 4} textAnchor="end" fontSize="10" fill={colors.gray500}>
                    {value.toFixed(0)}
                  </SvgText>
                );
              })}
            </Svg>

            {hoveredDay !== null && dailyData[hoveredDay] && (
              <PointTooltip
                x={padding + (hoveredDay / (dailyData.length - 1 || 1)) * chartWidth}
                title={`Day ${dailyData[hoveredDay].day}`}
                rows={[
                  { label: "Spending:", value: `${dailyData[hoveredDay].cost.toFixed(2)} ${CURRENCY}`, color: colors.red500 },
                  { label: "Money Added:", value: `${dailyData[hoveredDay].revenue.toFixed(2)} ${CURRENCY}`, color: colors.yellow500 },
                  {
                    label: "Net Revenue:",
                    value: `${dailyData[hoveredDay].netRevenue.toFixed(2)} ${CURRENCY}`,
                    color: dailyData[hoveredDay].netRevenue >= 0 ? colors.green600 : colors.red500,
                  },
                ]}
                onClose={() => setHoveredDay(null)}
              />
            )}
          </View>
        </ScrollView>
      </View>
    );
  }

  function renderGraph() {
    return (
      <ScrollView>
        <View style={styles.graphTypeRow}>
          <TabButton label="Monthly" active={graphType === "monthly"} activeColor={colors.blue600} onPress={() => setGraphType("monthly")} />
          <TabButton label="Daily" active={graphType === "daily"} activeColor={colors.blue600} onPress={() => setGraphType("daily")} />
        </View>

        {graphType === "daily" && (
          <View style={styles.dailySelectors}>
            <OptionPicker
              label="Year:"
              valueLabel={String(dailyYear)}
              options={availableYears.map((y) => ({ label: String(y), value: y }))}
              onSelect={setDailyYear}
              isSelected={(v) => v === dailyYear}
            />
            <OptionPicker
              label="Month:"
              valueLabel={MONTH_NAMES[dailyMonth - 1]}
              options={MONTH_NAMES.map((m, i) => ({ label: m, value: i + 1 }))}
              onSelect={setDailyMonth}
              isSelected={(v) => v === dailyMonth}
            />
          </View>
        )}

        {graphType === "monthly" ? renderMonthlyGraph(activeMonthlyData) : renderDailyGraph()}
      </ScrollView>
    );
  }

  const handleNewAnalysis = async () => {
    setAnalysisLoading(true);
    setAnalysisError(null);

    try {
      const analysis = await analyzeFinances(transactions);
      await saveAnalysis(analysis);
      setAnalysisData(analysis);
    } catch (error) {
      setAnalysisError(error.message);
    } finally {
      setAnalysisLoading(false);
    }
  };

  function renderAnomalies() {
    const { categoryAnomalies, transactionAnomalies, hasAnomalies } = anomalies;

    if (!hasAnomalies) {
      return (
        <View style={styles.anomalyOkBox}>
          <Icon name="checkmark-circle" size={18} color={colors.green600} />
          <Text style={styles.anomalyOkText}>No unusual spending detected this month.</Text>
        </View>
      );
    }

    return (
      <View style={{ gap: spacing.sm }}>
        <Text style={styles.sectionTitle}>Anomalies</Text>
        {categoryAnomalies.map((a) => (
          <View
            key={`cat-${a.category}`}
            style={[styles.anomalyCard, { borderColor: a.severity === "high" ? colors.red200 : colors.yellow100 }]}
          >
            <Icon
              name="trending-up"
              size={18}
              color={a.severity === "high" ? colors.red600 : colors.yellow600}
            />
            <Text style={styles.anomalyText}>{a.message}</Text>
          </View>
        ))}
        {transactionAnomalies.map((a) => (
          <View key={`tx-${a.transactionId}`} style={[styles.anomalyCard, { borderColor: colors.yellow100 }]}>
            <Icon name="warning-outline" size={18} color={colors.yellow600} />
            <Text style={styles.anomalyText}>{a.message}</Text>
          </View>
        ))}
      </View>
    );
  }

  function renderAnalysis() {
    if (analysisLoading) {
      return (
        <View style={styles.centerPad}>
          <ActivityIndicator size="large" color={colors.purple600} />
          <Text style={styles.analysisLoadingTitle}>Analyzing your finances...</Text>
          <Text style={styles.analysisLoadingSub}>This may take a few seconds</Text>
        </View>
      );
    }

    if (analysisError) {
      return (
        <View style={{ padding: spacing.md }}>
          <View style={styles.errorBox}>
            <View style={styles.errorTitleRow}>
              <Icon name="alert-circle" size={16} color={colors.red700} />
              <Text style={styles.errorTitle}>Analysis Error</Text>
            </View>
            <Text style={styles.errorMessage}>{analysisError}</Text>
          </View>
          <Button label="Try Again" icon="refresh-outline" onPress={handleNewAnalysis} style={{ backgroundColor: colors.purple600 }} />
        </View>
      );
    }

    if (!analysisData) {
      return (
        <ScrollView contentContainerStyle={{ gap: spacing.md, padding: spacing.xs }}>
          {renderAnomalies()}
          <View style={styles.centerPad}>
            <View style={styles.analysisIconCircle}>
              <Icon name="analytics-outline" size={30} color={colors.purple600} />
            </View>
            <Text style={styles.analysisEmptyTitle}>Local ML Analysis</Text>
            <Text style={styles.analysisEmptyText}>
              Analyze your spending patterns using a local statistical model. Runs entirely on your device — no API costs, full privacy.
            </Text>
            <Button
              label={transactions.length === 0 ? "No transactions to analyze" : "Analyze My Finances"}
              icon="sparkles-outline"
              disabled={transactions.length === 0}
              onPress={handleNewAnalysis}
              style={transactions.length === 0 ? undefined : { backgroundColor: colors.purple600 }}
            />
          </View>
        </ScrollView>
      );
    }

    const predictions = analysisData.predictions;

    return (
      <ScrollView contentContainerStyle={{ gap: spacing.md, padding: spacing.xs }}>
        <View style={styles.analysisHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>Financial Analysis</Text>
            {!!analysisData.metadata?.analyzedAt && (
              <Text style={styles.subtleText}>Last analyzed: {new Date(analysisData.metadata.analyzedAt).toLocaleString()}</Text>
            )}
          </View>
          <IconButton name="refresh-outline" onPress={handleNewAnalysis} color={colors.purple700} background={colors.purple100} />
        </View>

        {renderAnomalies()}

        <View style={styles.graphTypeRow}>
          <TabButton label="List" active={analysisViewMode === "list"} activeColor={colors.purple600} onPress={() => setAnalysisViewMode("list")} />
          <TabButton label="Graph" active={analysisViewMode === "graph"} activeColor={colors.purple600} onPress={() => setAnalysisViewMode("graph")} />
        </View>

        {analysisViewMode === "graph" && predictions && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>3-Month Predictions Chart</Text>
            <PredictionsChart predictions={predictions} currentCard={currentCard} />
            <View style={styles.legendRow}>
              <LegendDot color={colors.red600} label="Cost" />
              <LegendDot color={colors.green600} label="Revenue" />
              <LegendDot color={colors.blue600} label="Predicted Balance" />
            </View>
            <View style={{ marginTop: spacing.md }}>
              {predictions.months?.map((month, i) => {
                const currentBalance = currentCard?.amount ?? 0;
                let predictedBalance = currentBalance;
                for (let j = 0; j <= i; j++) predictedBalance += predictions.netBalance?.[j] || 0;
                return (
                  <View key={i} style={styles.tableRow}>
                    <Text style={[styles.tableCell, { flex: 1, fontWeight: "700", textAlign: "left" }]}>{month}</Text>
                    <Text style={[styles.tableCell, { color: colors.red600 }]}>{predictions.totalCost?.[i]?.toFixed(0) || 0} {CURRENCY}</Text>
                    <Text style={[styles.tableCell, { color: colors.green600 }]}>{predictions.totalRevenue?.[i]?.toFixed(0) || 0} {CURRENCY}</Text>
                    <Text style={[styles.tableCell, { fontWeight: "700", color: predictedBalance >= 0 ? colors.blue600 : colors.red600 }]}>
                      {predictedBalance.toFixed(0)} {CURRENCY}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {analysisViewMode === "list" && analysisData.summary && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Summary</Text>
            <View style={styles.summaryGrid}>
              <View style={styles.summaryCell}>
                <Text style={styles.subtleText}>Avg. Monthly Spending:</Text>
                <Text style={[styles.summaryValue, { color: colors.red600 }]}>{analysisData.summary.averageMonthlySpending?.toFixed(2) || "0.00"} {CURRENCY}</Text>
              </View>
              <View style={styles.summaryCell}>
                <Text style={styles.subtleText}>Avg. Monthly Revenue:</Text>
                <Text style={[styles.summaryValue, { color: colors.green600 }]}>{analysisData.summary.averageMonthlyRevenue?.toFixed(2) || "0.00"} {CURRENCY}</Text>
              </View>
              {!!analysisData.summary.spendingTrend && (
                <View style={[styles.summaryCell, { width: "100%" }]}>
                  <Text style={styles.subtleText}>Spending Trend:</Text>
                  <Text
                    style={[
                      styles.summaryValue,
                      {
                        color:
                          analysisData.summary.spendingTrend === "increasing"
                            ? colors.red600
                            : analysisData.summary.spendingTrend === "decreasing"
                            ? colors.green600
                            : colors.gray600,
                      },
                    ]}
                  >
                    {analysisData.summary.spendingTrend.charAt(0).toUpperCase() + analysisData.summary.spendingTrend.slice(1)}
                  </Text>
                </View>
              )}
              {!!analysisData.summary.topSpendingCategories?.length && (
                <View style={[styles.summaryCell, { width: "100%" }]}>
                  <Text style={styles.subtleText}>Top Spending Categories:</Text>
                  <View style={styles.chipRow}>
                    {analysisData.summary.topSpendingCategories.map((cat, i) => (
                      <View key={i} style={styles.chip}>
                        <Text style={styles.chipText}>{cat}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </View>
          </View>
        )}

        {analysisViewMode === "list" && predictions && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>3-Month Predictions</Text>
            {!!predictions.months && (
              <>
                <View style={styles.predictionMonthsRow}>
                  {predictions.months.map((month, i) => {
                    const currentBalance = currentCard?.amount ?? 0;
                    let predictedBalance = currentBalance;
                    for (let j = 0; j <= i; j++) predictedBalance += predictions.netBalance?.[j] || 0;
                    return (
                      <View key={i} style={styles.predictionMonthCard}>
                        <Text style={styles.predictionMonthLabel}>{month}</Text>
                        {!!predictions.totalCost && (
                          <Text style={[styles.predictionLine, { color: colors.red600 }]}>Cost: {predictions.totalCost[i]?.toFixed(0) || "0"} {CURRENCY}</Text>
                        )}
                        {!!predictions.totalRevenue && (
                          <Text style={[styles.predictionLine, { color: colors.green600 }]}>Revenue: {predictions.totalRevenue[i]?.toFixed(0) || "0"} {CURRENCY}</Text>
                        )}
                        {!!predictions.netBalance && (
                          <Text style={[styles.predictionLine, { color: predictions.netBalance[i] >= 0 ? colors.green700 : colors.red700 }]}>
                            Net: {predictions.netBalance[i]?.toFixed(0) || "0"} {CURRENCY}
                          </Text>
                        )}
                        <View style={styles.predictionBalanceWrap}>
                          <Text style={[styles.predictionBalance, { color: predictedBalance >= 0 ? colors.blue600 : colors.red600 }]}>
                            Balance: {predictedBalance.toFixed(0)} {CURRENCY}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
                <Text style={styles.currentBalanceNote}>Current Balance: {(currentCard?.amount ?? 0).toFixed(2)} {CURRENCY}</Text>
              </>
            )}

            {!!predictions.costs && Object.keys(predictions.costs).length > 0 && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.subsectionTitle}>Predicted Costs by Category:</Text>
                {Object.entries(predictions.costs).map(([category, values]) => (
                  <View key={category} style={[styles.categoryRow, { backgroundColor: colors.red50 }]}>
                    <Text style={styles.categoryRowLabel}>{category}</Text>
                    <View style={styles.categoryRowValues}>
                      {Array.isArray(values) &&
                        values.map((v, i) => (
                          <Text key={i} style={[styles.categoryRowValue, { color: colors.red600 }]}>
                            {v?.toFixed(0) || "0"} {CURRENCY}
                          </Text>
                        ))}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {!!predictions.revenue && Object.keys(predictions.revenue).length > 0 && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.subsectionTitle}>Predicted Revenue by Category:</Text>
                {Object.entries(predictions.revenue).map(([category, values]) => (
                  <View key={category} style={[styles.categoryRow, { backgroundColor: colors.green50 }]}>
                    <Text style={styles.categoryRowLabel}>{category}</Text>
                    <View style={styles.categoryRowValues}>
                      {Array.isArray(values) &&
                        values.map((v, i) => (
                          <Text key={i} style={[styles.categoryRowValue, { color: colors.green600 }]}>
                            {v?.toFixed(0) || "0"} {CURRENCY}
                          </Text>
                        ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {analysisViewMode === "list" && !!analysisData.insights?.length && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>ML Insights</Text>
            {analysisData.insights.map((insight, i) => (
              <View key={i} style={styles.insightRow}>
                <Icon name="bulb-outline" size={14} color={colors.purple500} />
                <Text style={styles.insightText}>{insight}</Text>
              </View>
            ))}
          </View>
        )}

        {analysisViewMode === "list" && !!analysisData.categoryBreakdown && Object.keys(analysisData.categoryBreakdown).length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Category Analysis</Text>
            {Object.entries(analysisData.categoryBreakdown).map(([category, data]) => (
              <View key={category} style={styles.breakdownRow}>
                <View style={styles.breakdownHeaderRow}>
                  <Text style={styles.breakdownCategory}>{category}</Text>
                  <View
                    style={[
                      styles.trendBadge,
                      {
                        backgroundColor:
                          data.predictedTrend === "up" ? colors.red100 : data.predictedTrend === "down" ? colors.green100 : colors.gray100,
                      },
                    ]}
                  >
                    <Icon
                      name={data.predictedTrend === "up" ? "arrow-up" : data.predictedTrend === "down" ? "arrow-down" : "remove"}
                      size={11}
                      color={data.predictedTrend === "up" ? colors.red700 : data.predictedTrend === "down" ? colors.green700 : colors.gray700}
                    />
                    <Text
                      style={{
                        fontSize: fontSize.xs,
                        color: data.predictedTrend === "up" ? colors.red700 : data.predictedTrend === "down" ? colors.green700 : colors.gray700,
                      }}
                    >
                      {data.predictedTrend === "up" ? "Increasing" : data.predictedTrend === "down" ? "Decreasing" : "Stable"}
                    </Text>
                  </View>
                </View>
                {!!data.currentAverage && <Text style={styles.subtleText}>Current avg: {data.currentAverage.toFixed(2)} {CURRENCY}</Text>}
                {!!data.recommendation && <Text style={styles.breakdownRecommendation}>{data.recommendation}</Text>}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    );
  }

  function renderCategoryBreakdown() {
    const costTx = filteredTransactions.filter((tx) => tx.type === "cost");
    const totalsByCategory = {};
    let grandTotal = 0;
    costTx.forEach((tx) => {
      const cat = tx.category || "Other";
      totalsByCategory[cat] = (totalsByCategory[cat] || 0) + tx.amount;
      grandTotal += tx.amount;
    });

    const slices = Object.entries(totalsByCategory)
      .map(([category, total]) => ({
        category,
        total,
        percent: grandTotal > 0 ? (total / grandTotal) * 100 : 0,
        style: CATEGORY_STYLE[category] || DEFAULT_CATEGORY_STYLE,
      }))
      .sort((a, b) => b.total - a.total);

    if (slices.length === 0) {
      return (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <View style={styles.emptyWrap}>
            <Icon name="pie-chart-outline" size={38} color={colors.gray300} />
            <Text style={styles.emptyText}>No spending in this period</Text>
          </View>
        </ScrollView>
      );
    }

    const size = 220;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 4;

    let cumulativeAngle = -Math.PI / 2; // 12 o'clock
    const arcs = slices.map((slice) => {
      const angle = (slice.percent / 100) * Math.PI * 2;
      const startAngle = cumulativeAngle;
      const endAngle = cumulativeAngle + angle;
      cumulativeAngle = endAngle;

      if (slice.percent >= 99.99) {
        return { category: slice.category, isFullCircle: true, color: slice.style.fg };
      }

      const x1 = cx + r * Math.cos(startAngle);
      const y1 = cy + r * Math.sin(startAngle);
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = angle > Math.PI ? 1 : 0;

      return {
        category: slice.category,
        d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`,
        color: slice.style.fg,
      };
    });

    return (
      <ScrollView contentContainerStyle={styles.categoryBody}>
        <View style={styles.pieWrap}>
          <Svg width={size} height={size}>
            {arcs.map((arc) =>
              arc.isFullCircle ? (
                <Circle key={arc.category} cx={cx} cy={cy} r={r} fill={arc.color} />
              ) : (
                <Path key={arc.category} d={arc.d} fill={arc.color} />
              )
            )}
            <Circle cx={cx} cy={cy} r={r * 0.55} fill={colors.surface} />
          </Svg>
          <View style={styles.pieCenterLabel} pointerEvents="none">
            <Text style={styles.pieCenterAmount}>{grandTotal.toFixed(2)}</Text>
            <Text style={styles.pieCenterCurrency}>{CURRENCY} spent</Text>
          </View>
        </View>

        <View style={styles.legendList}>
          {slices.map((slice) => (
            <View key={slice.category} style={styles.legendRow}>
              <View style={[styles.legendIconWrap, { backgroundColor: slice.style.bg }]}>
                <Icon name={slice.style.icon} size={15} color={slice.style.fg} />
              </View>
              <Text style={styles.legendCategory} numberOfLines={1}>{slice.category}</Text>
              <Text style={styles.legendPercent}>{slice.percent.toFixed(1)}%</Text>
              <Text style={styles.legendAmount}>
                {slice.total.toFixed(2)} {CURRENCY}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }

  const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const HEATMAP_BUCKET_COLORS = [colors.gray100, "#fecaca", "#fca5a5", "#f87171", "#dc2626"];

  function heatmapBucketColor(amount, maxAmount) {
    if (amount <= 0 || maxAmount <= 0) return HEATMAP_BUCKET_COLORS[0];
    const ratio = amount / maxAmount;
    if (ratio > 0.75) return HEATMAP_BUCKET_COLORS[4];
    if (ratio > 0.5) return HEATMAP_BUCKET_COLORS[3];
    if (ratio > 0.25) return HEATMAP_BUCKET_COLORS[2];
    return HEATMAP_BUCKET_COLORS[1];
  }

  function renderCalendarHeatmap() {
    const { days, firstWeekday, maxAmount } = heatmapData;
    const selectedDay = selectedHeatmapDay !== null ? days.find((d) => d.day === selectedHeatmapDay) : null;

    return (
      <ScrollView contentContainerStyle={styles.categoryBody}>
        <View style={styles.dailySelectors}>
          <OptionPicker
            label="Year:"
            valueLabel={String(dailyYear)}
            options={availableYears.map((y) => ({ label: String(y), value: y }))}
            onSelect={(y) => {
              setDailyYear(y);
              setSelectedHeatmapDay(null);
            }}
            isSelected={(v) => v === dailyYear}
          />
          <OptionPicker
            label="Month:"
            valueLabel={MONTH_NAMES[dailyMonth - 1]}
            options={MONTH_NAMES.map((m, i) => ({ label: m, value: i + 1 }))}
            onSelect={(m) => {
              setDailyMonth(m);
              setSelectedHeatmapDay(null);
            }}
            isSelected={(v) => v === dailyMonth}
          />
        </View>

        {maxAmount <= 0 ? (
          <View style={styles.emptyWrap}>
            <Icon name="calendar-outline" size={38} color={colors.gray300} />
            <Text style={styles.emptyText}>No spending in {MONTH_NAMES[dailyMonth - 1]} {dailyYear}</Text>
          </View>
        ) : (
          <>
            <View style={styles.heatmapWeekdayRow}>
              {WEEKDAY_LABELS.map((w) => (
                <Text key={w} style={styles.heatmapWeekdayLabel}>{w}</Text>
              ))}
            </View>
            <View style={styles.heatmapGrid}>
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <View key={`pad-${i}`} style={styles.heatmapCell} />
              ))}
              {days.map(({ day, amount }) => (
                <Pressable
                  key={day}
                  style={[
                    styles.heatmapCell,
                    styles.heatmapDayCell,
                    { backgroundColor: heatmapBucketColor(amount, maxAmount) },
                    selectedHeatmapDay === day && styles.heatmapDayCellSelected,
                  ]}
                  onPress={() => setSelectedHeatmapDay(selectedHeatmapDay === day ? null : day)}
                >
                  <Text style={[styles.heatmapDayNumber, amount / maxAmount > 0.5 && styles.heatmapDayNumberLight]}>
                    {day}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.heatmapLegendRow}>
              <Text style={styles.heatmapLegendLabel}>Less</Text>
              {HEATMAP_BUCKET_COLORS.map((c, i) => (
                <View key={i} style={[styles.heatmapLegendSwatch, { backgroundColor: c }]} />
              ))}
              <Text style={styles.heatmapLegendLabel}>More</Text>
            </View>

            {selectedDay && (
              <View style={styles.heatmapDetailBox}>
                <Text style={styles.heatmapDetailTitle}>
                  {MONTH_NAMES[dailyMonth - 1]} {selectedDay.day}, {dailyYear}
                </Text>
                <Text style={styles.heatmapDetailAmount}>
                  {selectedDay.amount.toFixed(2)} {CURRENCY} spent
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    );
  }

  function renderTransactionRow({ item: tx }) {
    const time = formatTime(tx.date);
    const category = tx.category || "Other";
    const formattedAmount = Number(tx.amount).toFixed(2).replace(".", ",");

    return (
      <View style={styles.txRow}>
        {transactionTab === "scheduled" && onToggleIncludeInExpected && (
          <Checkbox
            checked={tx.includeInExpected !== false}
            onPress={() => onToggleIncludeInExpected(tx.id, tx.includeInExpected !== false ? false : true)}
          />
        )}

        <TransactionIcon category={category} />

        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.txTitleRow}>
            <Text style={styles.txTitle} numberOfLines={1}>{tx.title}</Text>
            {!!tx.recurring && (
              <View style={styles.recurringBadge}>
                <Icon name="repeat-outline" size={11} color={colors.blue700} />
                <Text style={styles.recurringBadgeText}>
                  {tx.recurrenceInterval
                    ? tx.recurrenceInterval.charAt(0).toUpperCase() + tx.recurrenceInterval.slice(1)
                    : "Recurring"}
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.txSubtitle} numberOfLines={2}>
            {transactionTab === "scheduled" ? (
              <>
                Scheduled: {new Date(tx.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })} at {time} {"·"} {category}
                {tx.includeInExpected === false ? "  (Excluded from expected revenue)" : ""}
              </>
            ) : (
              <>{formatDateWithTime(tx.date)} {"·"} {category}</>
            )}
          </Text>
        </View>

        <Text style={[styles.txAmount, { color: tx.type === "cost" ? colors.red600 : colors.green600 }]}>
          {tx.type === "cost" ? "-" : "+"}
          {formattedAmount} {CURRENCY}
        </Text>

        {!!onDeleteTransaction && (
          <IconButton
            name="trash-outline"
            size={17}
            color={colors.gray400}
            onPress={async () => {
              const confirmed = await confirmAsync(`Are you sure you want to delete transaction "${tx.title}"?`, "Delete transaction");
              if (confirmed) onDeleteTransaction(tx.id);
            }}
          />
        )}
      </View>
    );
  }

  // Daily/Weekly/Monthly/All filter row — only meaningful in list mode for the current tab.
  const filterRowBlock =
    transactionTab === "current" ? (
      <View style={styles.tabRow}>
        <TabButton label="Daily" active={filter === "daily"} onPress={() => setFilter("daily")} />
        <TabButton label="Weekly" active={filter === "weekly"} onPress={() => setFilter("weekly")} />
        <TabButton label="Monthly" active={filter === "monthly"} onPress={() => setFilter("monthly")} />
        <TabButton label="All" active={filter === "all"} onPress={() => setFilter("all")} />
      </View>
    ) : null;

  const totalRevenueBlock =
    transactionTab === "current" ? (
      <Text style={[styles.totalRevenue, { color: totalRevenue >= 0 ? colors.green600 : colors.red600 }]}>
        Total Revenue: {formattedRevenue} {CURRENCY}
      </Text>
    ) : null;

  // Scheduled-tab filter + info box + expected-revenue summary. This block can be
  // tall (multi-line info text + a 5-row summary card), so in list mode it rides
  // inside the FlatList's ListHeaderComponent instead of sitting as a fixed
  // sibling above it — otherwise, on shorter screens, it could squeeze the list's
  // flex:1 region down to ~0 height and leave nothing visible or scrollable below it.
  const scheduledExtrasBlock =
    transactionTab === "scheduled" ? (
      <>
        {scheduledMonths.length > 0 && (
          <View style={{ marginBottom: spacing.md }}>
            <OptionPicker
              label="Filter by Month:"
              valueLabel={
                selectedMonth === "all"
                  ? "All Months"
                  : (() => {
                      const [year, month] = selectedMonth.split("-");
                      const date = new Date(Number(year), Number(month) - 1);
                      return date.toLocaleString("default", { month: "short" }) + " " + year;
                    })()
              }
              options={[
                { label: "All Months", value: "all" },
                ...scheduledMonths.map((monthKey) => {
                  const [year, month] = monthKey.split("-");
                  const date = new Date(Number(year), Number(month) - 1);
                  return { label: date.toLocaleString("default", { month: "short" }) + " " + year, value: monthKey };
                }),
              ]}
              onSelect={setSelectedMonth}
              isSelected={(v) => v === selectedMonth}
            />
          </View>
        )}

        <View style={{ marginBottom: spacing.lg, gap: spacing.sm }}>
          <View style={styles.infoBox}>
            <View style={styles.infoBoxTitleRow}>
              <Icon name="information-circle" size={16} color={colors.blue700} />
              <Text style={styles.infoBoxTitle}>Scheduled Transactions</Text>
            </View>
            <Text style={styles.infoBoxText}>
              These transactions will be processed automatically when their scheduled date arrives. They do not affect your current balance or
              limits. Uncheck transactions to exclude them from expected revenue calculations.
            </Text>
          </View>

          {scheduledTransactions.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Expected Revenue</Text>
              <View style={styles.summaryLine}>
                <Text style={styles.subtleText}>Expected Revenue:</Text>
                <Text style={[styles.summaryLineValue, { color: colors.green600 }]}>+{expectedRevenue.revenue.toFixed(2).replace(".", ",")} {CURRENCY}</Text>
              </View>
              <View style={styles.summaryLine}>
                <Text style={styles.subtleText}>Expected Spending:</Text>
                <Text style={[styles.summaryLineValue, { color: colors.red600 }]}>-{expectedRevenue.cost.toFixed(2).replace(".", ",")} {CURRENCY}</Text>
              </View>
              <View style={[styles.summaryLine, styles.summaryLineBorder]}>
                <Text style={styles.subtleBold}>Net Expected Revenue:</Text>
                <Text style={[styles.summaryLineValueBold, { color: expectedRevenue.net >= 0 ? colors.green600 : colors.red600 }]}>
                  {expectedRevenue.net >= 0 ? "+" : ""}
                  {expectedRevenue.net.toFixed(2).replace(".", ",")} {CURRENCY}
                </Text>
              </View>
              {!!currentCard && projectedBalance !== null && (
                <>
                  <View style={[styles.summaryLine, styles.summaryLineBorder]}>
                    <Text style={styles.subtleText}>Current Balance:</Text>
                    <Text style={styles.summaryLineValue}>{Number(currentCard.amount || 0).toFixed(2).replace(".", ",")} {CURRENCY}</Text>
                  </View>
                  <View style={styles.summaryLine}>
                    <Text style={styles.subtleBold}>Projected Balance:</Text>
                    <Text style={[styles.projectedBalance, { color: projectedBalance >= 0 ? colors.green600 : colors.red600 }]}>
                      {projectedBalance.toFixed(2).replace(".", ",")} {CURRENCY}
                    </Text>
                  </View>
                </>
              )}
            </View>
          )}
        </View>
      </>
    ) : null;

  return (
    <View style={styles.container}>
      <View style={styles.tabRow}>
        <TabButton
          label={`Current (${currentTransactions.length})`}
          active={transactionTab === "current"}
          onPress={() => {
            setTransactionTab("current");
            setViewMode("list");
          }}
        />
        <TabButton
          label={`Scheduled (${scheduledTransactions.length})`}
          active={transactionTab === "scheduled"}
          onPress={() => {
            setTransactionTab("scheduled");
            setViewMode("list");
          }}
        />
        <TabButton label="ML Analysis" active={transactionTab === "analysis"} activeColor={colors.purple600} onPress={() => setTransactionTab("analysis")} />
      </View>

      {transactionTab !== "analysis" && (
        <View style={styles.tabRow}>
          <TabButton label="List" active={viewMode === "list"} onPress={() => setViewMode("list")} />
          <TabButton label="Graph" active={viewMode === "graph"} onPress={() => setViewMode("graph")} />
          {transactionTab === "current" && (
            <TabButton label="Categories" active={viewMode === "categories"} onPress={() => setViewMode("categories")} />
          )}
          {transactionTab === "current" && (
            <TabButton label="Calendar" active={viewMode === "calendar"} onPress={() => setViewMode("calendar")} />
          )}
        </View>
      )}

      {/* In graph/analysis mode these stay as fixed siblings above the chart/analysis
          ScrollView, same as before. In list mode they move into the FlatList's
          ListHeaderComponent below so the whole screen is one scrollable region. */}
      {viewMode !== "list" && (
        <>
          {filterRowBlock}
          {totalRevenueBlock}
          {scheduledExtrasBlock}
        </>
      )}

      <View style={{ flex: 1, minHeight: 0 }}>
        {transactionTab === "analysis" ? (
          renderAnalysis()
        ) : viewMode === "graph" ? (
          renderGraph()
        ) : viewMode === "categories" && transactionTab === "current" ? (
          renderCategoryBreakdown()
        ) : viewMode === "calendar" && transactionTab === "current" ? (
          renderCalendarHeatmap()
        ) : (
          <FlatList
            data={filteredTransactions}
            keyExtractor={(tx) => tx.id}
            renderItem={renderTransactionRow}
            ListHeaderComponent={
              <>
                {filterRowBlock}
                {totalRevenueBlock}
                {scheduledExtrasBlock}
              </>
            }
            contentContainerStyle={filteredTransactions.length === 0 ? { flexGrow: 1 } : { paddingBottom: spacing.md }}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Icon name="receipt-outline" size={38} color={colors.gray300} />
                <Text style={styles.emptyText}>No transactions found</Text>
              </View>
            }
          />
        )}
      </View>
    </View>
  );
}

function LegendDot({ color, label }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
    </View>
  );
}

function PointTooltip({ x, title, rows, onClose }) {
  const left = Math.max(8, x - 90);
  return (
    <Pressable style={[styles.tooltip, { left, top: 10 }]} onPress={onClose}>
      <View style={styles.tooltipHeaderRow}>
        <Text style={styles.tooltipTitle}>{title}</Text>
        <Icon name="close" size={13} color="rgba(255,255,255,0.6)" />
      </View>
      {rows.map((row, i) => (
        <View key={i} style={styles.tooltipRow}>
          <Text style={styles.tooltipLabel}>{row.label}</Text>
          <Text style={[styles.tooltipValue, { color: row.color, fontWeight: row.bold ? "700" : "600" }]}>{row.value}</Text>
        </View>
      ))}
    </Pressable>
  );
}

function PredictionsChart({ predictions, currentCard }) {
  const months = predictions.months || [];
  const costs = predictions.totalCost || [];
  const revenues = predictions.totalRevenue || [];
  const netBalance = predictions.netBalance || [];

  const currentBalance = currentCard?.amount ?? 0;
  const predictedBalances = months.map((_, i) => {
    let balance = currentBalance;
    for (let j = 0; j <= i; j++) balance += netBalance[j] || 0;
    return balance;
  });

  const allValues = [...costs, ...revenues, ...predictedBalances.map(Math.abs)];
  const maxValue = Math.max(...allValues, 100);

  const width = 500;
  const height = 300;
  const padding = 50;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;

  const getX = (i) => padding + (i * chartWidth) / (months.length - 1 || 1);
  const getY = (val) => padding + chartHeight - (val / maxValue) * chartHeight;

  const createPath = (values) => {
    if (values.length === 0) return "";
    return values.map((v, i) => `${i === 0 ? "M" : "L"} ${getX(i)} ${getY(v)}`).join(" ");
  };

  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => (
        <Fragment key={i}>
          <Line
            x1={padding}
            y1={padding + chartHeight * (1 - ratio)}
            x2={width - padding}
            y2={padding + chartHeight * (1 - ratio)}
            stroke={colors.gray200}
            strokeDasharray="4"
          />
          <SvgText x={padding - 5} y={padding + chartHeight * (1 - ratio) + 4} textAnchor="end" fontSize="10" fill={colors.gray500}>
            {(maxValue * ratio).toFixed(0)}
          </SvgText>
        </Fragment>
      ))}

      {months.map((month, i) => (
        <SvgText key={i} x={getX(i)} y={height - 10} textAnchor="middle" fontSize="10" fill={colors.gray500}>
          {month}
        </SvgText>
      ))}

      <Path d={createPath(costs)} fill="none" stroke={colors.red600} strokeWidth="2.5" />
      {costs.map((v, i) => (
        <Circle key={`cost-${i}`} cx={getX(i)} cy={getY(v)} r="4" fill={colors.red600} />
      ))}

      <Path d={createPath(revenues)} fill="none" stroke={colors.green600} strokeWidth="2.5" />
      {revenues.map((v, i) => (
        <Circle key={`rev-${i}`} cx={getX(i)} cy={getY(v)} r="4" fill={colors.green600} />
      ))}

      <Path d={createPath(predictedBalances.map((v) => Math.max(0, v)))} fill="none" stroke={colors.blue600} strokeWidth="2.5" strokeDasharray="5,5" />
      {predictedBalances.map((v, i) => (
        <Circle key={`bal-${i}`} cx={getX(i)} cy={getY(Math.max(0, v))} r="4" fill={colors.blue600} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  tabRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tabButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  tabButtonPressed: {
    backgroundColor: colors.gray100,
  },
  tabButtonText: {
    ...type.label,
    textTransform: "none",
    color: colors.textSecondary,
  },
  tabButtonTextActive: {
    color: colors.white,
    fontWeight: "700",
  },
  totalRevenue: {
    ...type.title,
    marginBottom: spacing.lg,
  },
  pickerBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    alignSelf: "flex-start",
  },
  pickerBoxPressed: {
    backgroundColor: colors.gray50,
  },
  pickerLabel: {
    fontSize: fontSize.sm,
    fontWeight: "500",
    color: colors.textSecondary,
  },
  pickerValue: {
    fontSize: fontSize.sm,
    color: colors.textPrimary,
    fontWeight: "700",
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
  },
  optionSelected: {
    backgroundColor: colors.primary50,
  },
  optionPressed: {
    backgroundColor: colors.gray50,
  },
  optionText: {
    fontSize: fontSize.base,
    color: colors.textPrimary,
    fontWeight: "500",
  },
  optionTextSelected: {
    color: colors.primary700,
    fontWeight: "700",
  },
  infoBox: {
    backgroundColor: colors.blue50,
    borderWidth: 1,
    borderColor: colors.blue200,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  infoBoxTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  infoBoxTitle: {
    fontWeight: "700",
    color: colors.blue900,
  },
  infoBoxText: {
    color: colors.blue700,
    fontSize: fontSize.xs,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadow.xs,
  },
  cardTitle: {
    ...type.titleSm,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  summaryLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: spacing.xs,
  },
  summaryLineBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
  },
  summaryLineValue: {
    fontWeight: "600",
    fontSize: fontSize.base,
  },
  summaryLineValueBold: {
    fontWeight: "700",
    fontSize: fontSize.base,
  },
  subtleText: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  subtleBold: {
    fontSize: fontSize.sm,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  projectedBalance: {
    fontWeight: "700",
    fontSize: fontSize.lg,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  emptyText: {
    textAlign: "center",
    color: colors.textMuted,
    paddingVertical: spacing.xl,
  },
  noteText: {
    textAlign: "center",
    fontSize: fontSize.xs,
    color: colors.textMuted,
    marginBottom: spacing.md,
  },
  categoryBody: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  pieWrap: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  pieCenterLabel: {
    position: "absolute",
    alignItems: "center",
  },
  pieCenterAmount: {
    fontSize: fontSize.lg,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  pieCenterCurrency: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    marginTop: 2,
  },
  legendList: {
    gap: spacing.sm,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.sm,
  },
  legendIconWrap: {
    width: 30,
    height: 30,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  legendCategory: {
    ...type.bodyMedium,
    color: colors.textPrimary,
    flex: 1,
  },
  legendPercent: {
    fontSize: fontSize.xs,
    color: colors.textSecondary,
    width: 44,
    textAlign: "right",
  },
  legendAmount: {
    fontSize: fontSize.sm,
    fontWeight: "700",
    color: colors.textPrimary,
    width: 90,
    textAlign: "right",
  },
  heatmapWeekdayRow: {
    flexDirection: "row",
    marginBottom: spacing.xs,
  },
  heatmapWeekdayLabel: {
    flexBasis: "14.28%",
    textAlign: "center",
    fontSize: fontSize.xs,
    color: colors.textMuted,
    fontWeight: "600",
  },
  heatmapGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  heatmapCell: {
    flexBasis: "14.28%",
    aspectRatio: 1,
    padding: 3,
  },
  heatmapDayCell: {
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  heatmapDayCellSelected: {
    borderWidth: 2,
    borderColor: colors.primary600,
  },
  heatmapDayNumber: {
    fontSize: fontSize.xs,
    fontWeight: "600",
    color: colors.textSecondary,
  },
  heatmapDayNumberLight: {
    color: colors.white,
  },
  heatmapLegendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    marginTop: spacing.lg,
  },
  heatmapLegendLabel: {
    fontSize: fontSize.xs,
    color: colors.textMuted,
    marginHorizontal: spacing.xs,
  },
  heatmapLegendSwatch: {
    width: 14,
    height: 14,
    borderRadius: radius.sm,
  },
  heatmapDetailBox: {
    marginTop: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    alignItems: "center",
  },
  heatmapDetailTitle: {
    ...type.bodyMedium,
    color: colors.textPrimary,
  },
  heatmapDetailAmount: {
    fontSize: fontSize.md,
    fontWeight: "700",
    color: colors.red600,
    marginTop: 2,
  },
  txRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  txTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  txTitle: {
    ...type.bodyMedium,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  recurringBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: colors.blue50,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.full,
  },
  recurringBadgeText: {
    fontSize: 10,
    fontWeight: "700",
    color: colors.blue700,
  },
  txSubtitle: {
    ...type.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  txAmount: {
    fontWeight: "700",
    fontSize: fontSize.base,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    backgroundColor: colors.primary600,
    borderColor: colors.primary600,
  },
  graphWrap: {
    width: "100%",
  },
  graphTypeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  dailySelectors: {
    flexDirection: "row",
    gap: spacing.lg,
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.lg,
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  legendSwatch: {
    width: 14,
    height: 3,
    borderRadius: 2,
  },
  legendLabel: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  tooltip: {
    position: "absolute",
    backgroundColor: colors.gray900,
    borderRadius: radius.lg,
    padding: spacing.sm,
    minWidth: 180,
    maxWidth: 220,
    ...shadow.md,
  },
  tooltipHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.15)",
    paddingBottom: spacing.xs,
    marginBottom: spacing.xs,
  },
  tooltipTitle: {
    fontWeight: "700",
    color: colors.white,
  },
  tooltipRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 1,
  },
  tooltipLabel: {
    fontSize: fontSize.xs,
    color: "rgba(255,255,255,0.65)",
  },
  tooltipValue: {
    fontSize: fontSize.xs,
  },
  monthlyCardsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    marginTop: spacing.md,
  },
  monthlyCard: {
    width: "47%",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  monthlyCardTitle: {
    fontWeight: "700",
    color: colors.textPrimary,
  },
  monthlyCardLine: {
    fontSize: fontSize.xs,
    marginTop: 2,
  },
  centerPad: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing["2xl"],
    paddingHorizontal: spacing.lg,
  },
  analysisLoadingTitle: {
    color: colors.textSecondary,
    fontWeight: "600",
    marginTop: spacing.md,
  },
  analysisLoadingSub: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
  },
  analysisIconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.purple100,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  analysisEmptyTitle: {
    ...type.title,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  analysisEmptyText: {
    color: colors.textSecondary,
    textAlign: "center",
    fontSize: fontSize.sm,
    marginBottom: spacing.lg,
  },
  errorBox: {
    backgroundColor: colors.red50,
    borderWidth: 1,
    borderColor: colors.red200,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  errorTitle: {
    color: colors.red700,
    fontWeight: "700",
  },
  errorMessage: {
    color: colors.red600,
    fontSize: fontSize.sm,
  },
  anomalyOkBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.green50,
    borderWidth: 1,
    borderColor: colors.green200,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  anomalyOkText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.green700,
    fontWeight: "500",
  },
  anomalyCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  anomalyText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textPrimary,
  },
  analysisHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    ...type.title,
    color: colors.textPrimary,
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  summaryCell: {
    width: "47%",
  },
  summaryValue: {
    fontWeight: "700",
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  chip: {
    backgroundColor: colors.purple100,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  chipText: {
    color: colors.purple700,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  predictionMonthsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  predictionMonthCard: {
    flexGrow: 1,
    flexBasis: "30%",
    backgroundColor: colors.surfaceAlt,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  predictionMonthLabel: {
    color: colors.textSecondary,
    fontWeight: "600",
    marginBottom: spacing.xs,
    fontSize: fontSize.sm,
  },
  predictionLine: {
    fontSize: fontSize.xs,
  },
  predictionBalanceWrap: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
  },
  predictionBalance: {
    fontWeight: "700",
    fontSize: fontSize.sm,
  },
  currentBalanceNote: {
    textAlign: "center",
    fontSize: fontSize.xs,
    color: colors.textMuted,
    marginTop: spacing.sm,
  },
  subsectionTitle: {
    fontSize: fontSize.sm,
    fontWeight: "700",
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.sm,
    borderRadius: radius.md,
    marginBottom: spacing.xs,
  },
  categoryRowLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
  categoryRowValues: {
    flexDirection: "row",
    gap: spacing.md,
  },
  categoryRowValue: {
    fontSize: fontSize.xs,
  },
  insightRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  insightText: {
    flex: 1,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  breakdownRow: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
  },
  breakdownHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  breakdownCategory: {
    fontWeight: "600",
    color: colors.textPrimary,
  },
  trendBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  breakdownRecommendation: {
    fontSize: fontSize.xs,
    color: colors.purple600,
    fontStyle: "italic",
    marginTop: spacing.xs,
  },
  tableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tableCell: {
    fontSize: fontSize.sm,
    flex: 1,
    textAlign: "right",
  },
});

// Local, dependency-free financial analysis service.
//
// The web app used @tensorflow/tfjs to train a tiny neural net on-device as a
// "best effort" predictor, always falling back to statistical smoothing when
// there wasn't enough data or training failed. `@tensorflow/tfjs-react-native`
// has no confirmed support for RN's New Architecture (which this Expo SDK
// requires), so that neural net is intentionally not ported — this module
// always uses the statistical path the web app already relied on as its
// fallback, with the same output shape.
import AsyncStorage from "@react-native-async-storage/async-storage";

const LOCAL_STORAGE_KEY = "ai_financial_analysis";

/**
 * Extract features from transactions for analysis
 */
const extractFeatures = (transactions) => {
  const monthlyData = {};
  const categories = new Set();

  transactions.forEach((tx) => {
    const date = new Date(tx.date);
    if (isNaN(date.getTime())) return;

    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const category = tx.category || "Other";
    const amount = Number(tx.amount) || 0;

    categories.add(category);

    if (!monthlyData[monthKey]) {
      monthlyData[monthKey] = { cost: 0, revenue: 0, categories: {} };
    }
    if (!monthlyData[monthKey].categories[category]) {
      monthlyData[monthKey].categories[category] = { cost: 0, revenue: 0 };
    }

    if (tx.type === "cost") {
      monthlyData[monthKey].cost += amount;
      monthlyData[monthKey].categories[category].cost += amount;
    } else {
      monthlyData[monthKey].revenue += amount;
      monthlyData[monthKey].categories[category].revenue += amount;
    }
  });

  return { monthlyData, categories: Array.from(categories) };
};

/**
 * Calculate statistics for analysis
 */
const calculateStatistics = (monthlyData, categories) => {
  const months = Object.keys(monthlyData).sort();

  let totalCost = 0;
  let totalRevenue = 0;
  const categoryTotals = {};

  categories.forEach((cat) => {
    categoryTotals[cat] = { cost: 0, revenue: 0, count: 0 };
  });

  months.forEach((month) => {
    totalCost += monthlyData[month].cost;
    totalRevenue += monthlyData[month].revenue;

    categories.forEach((cat) => {
      if (monthlyData[month].categories[cat]) {
        categoryTotals[cat].cost += monthlyData[month].categories[cat].cost;
        categoryTotals[cat].revenue += monthlyData[month].categories[cat].revenue;
        categoryTotals[cat].count++;
      }
    });
  });

  const numMonths = months.length || 1;
  const avgMonthlyCost = totalCost / numMonths;
  const avgMonthlyRevenue = totalRevenue / numMonths;

  let trend = "stable";
  if (months.length >= 2) {
    const recentMonths = months.slice(-3);
    const recentCosts = recentMonths.map((m) => monthlyData[m].cost);

    if (recentCosts.length >= 2) {
      const firstHalf = recentCosts.slice(0, Math.ceil(recentCosts.length / 2));
      const secondHalf = recentCosts.slice(Math.ceil(recentCosts.length / 2));
      const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
      const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;

      if (secondAvg > firstAvg * 1.1) trend = "increasing";
      else if (secondAvg < firstAvg * 0.9) trend = "decreasing";
    }
  }

  const topCategories = Object.entries(categoryTotals)
    .filter(([, data]) => data.cost > 0)
    .sort((a, b) => b[1].cost - a[1].cost)
    .slice(0, 3)
    .map(([cat]) => cat);

  return {
    avgMonthlyCost,
    avgMonthlyRevenue,
    totalCost,
    totalRevenue,
    trend,
    topCategories,
    categoryTotals,
    months,
    numMonths,
  };
};

/**
 * Predict future values using simple exponential smoothing with fallback to averages
 */
const predictWithSmoothing = (values, periods = 3, alpha = 0.3, fallbackAverage = 0) => {
  const nonZeroValues = values.filter((v) => v > 0);

  if (nonZeroValues.length === 0) {
    if (fallbackAverage > 0) return Array(periods).fill(fallbackAverage);
    return Array(periods).fill(0);
  }

  if (nonZeroValues.length === 1) {
    return Array(periods).fill(nonZeroValues[0]);
  }

  let forecast = values[0];
  for (let i = 1; i < values.length; i++) {
    forecast = alpha * values[i] + (1 - alpha) * forecast;
  }

  const avg = nonZeroValues.reduce((a, b) => a + b, 0) / nonZeroValues.length;
  if (forecast < avg * 0.1 && avg > 0) {
    forecast = avg;
  }

  const recentValues = values.slice(-Math.min(6, values.length));
  let trendFactor = 0;
  if (recentValues.length >= 2) {
    const changes = [];
    for (let i = 1; i < recentValues.length; i++) {
      changes.push(recentValues[i] - recentValues[i - 1]);
    }
    trendFactor = changes.reduce((a, b) => a + b, 0) / changes.length;

    const maxChange = avg * 0.2;
    trendFactor = Math.max(-maxChange, Math.min(maxChange, trendFactor));
  }

  const predictions = [];
  for (let i = 0; i < periods; i++) {
    predictions.push(Math.max(0, forecast + trendFactor * (i + 1)));
  }

  return predictions;
};

/**
 * Get next 3 month names
 */
const getNext3Months = () => {
  const months = [];
  const now = new Date();
  for (let i = 1; i <= 3; i++) {
    const futureDate = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const monthName = futureDate.toLocaleString("default", { month: "short" });
    const year = futureDate.getFullYear();
    months.push(`${monthName} ${year}`);
  }
  return months;
};

/**
 * Determine category trend
 */
const getCategoryTrend = (monthlyData, months, category) => {
  if (months.length < 2) return "stable";

  const values = months.map((m) => monthlyData[m].categories[category]?.cost || 0);

  const recentValues = values.slice(-3);
  if (recentValues.length < 2) return "stable";

  const firstHalf = recentValues.slice(0, Math.ceil(recentValues.length / 2));
  const secondHalf = recentValues.slice(Math.ceil(recentValues.length / 2));
  const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length || 0;
  const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length || 0;

  if (secondAvg > firstAvg * 1.15) return "up";
  if (secondAvg < firstAvg * 0.85) return "down";
  return "stable";
};

/**
 * Generate category recommendations
 */
const getRecommendation = (category, trend, avgCost, avgRevenue) => {
  if (trend === "up" && avgCost > 0) {
    return `${category} spending is increasing. Consider setting a budget limit.`;
  }
  if (trend === "down" && avgCost > 0) {
    return `Good job! ${category} spending is decreasing.`;
  }
  if (avgCost > avgRevenue && avgRevenue > 0) {
    return `${category} costs exceed revenue. Review expenses.`;
  }
  return `${category} spending is stable.`;
};

/**
 * Main analysis function - statistical smoothing model
 */
export const analyzeFinances = async (transactions) => {
  if (!transactions || transactions.length === 0) {
    throw new Error("No transactions available for analysis.");
  }

  const { monthlyData, categories } = extractFeatures(transactions);

  if (Object.keys(monthlyData).length === 0) {
    throw new Error("No valid transaction data found. Please add some transactions first.");
  }

  const stats = calculateStatistics(monthlyData, categories);
  const next3Months = getNext3Months();

  const categoryPredictions = {};
  const categoryRevenuePredictions = {};

  categories.forEach((cat) => {
    const costValues = stats.months.map((m) => monthlyData[m].categories[cat]?.cost || 0);
    const revenueValues = stats.months.map((m) => monthlyData[m].categories[cat]?.revenue || 0);

    const catAvgCost = stats.categoryTotals[cat].cost / (stats.categoryTotals[cat].count || 1);
    const catAvgRevenue = stats.categoryTotals[cat].revenue / (stats.categoryTotals[cat].count || 1);

    categoryPredictions[cat] = predictWithSmoothing(costValues, 3, 0.3, catAvgCost);
    if (revenueValues.some((v) => v > 0)) {
      categoryRevenuePredictions[cat] = predictWithSmoothing(revenueValues, 3, 0.3, catAvgRevenue);
    }
  });

  const costValues = stats.months.map((m) => monthlyData[m].cost);
  const revenueValues = stats.months.map((m) => monthlyData[m].revenue);

  let totalCostPredictions = predictWithSmoothing(costValues, 3, 0.3, stats.avgMonthlyCost);
  let totalRevenuePredictions = predictWithSmoothing(revenueValues, 3, 0.3, stats.avgMonthlyRevenue);

  if (totalCostPredictions.every((v) => v === 0) && stats.avgMonthlyCost > 0) {
    totalCostPredictions = Array(3).fill(stats.avgMonthlyCost);
  }
  if (totalRevenuePredictions.every((v) => v === 0) && stats.avgMonthlyRevenue > 0) {
    totalRevenuePredictions = Array(3).fill(stats.avgMonthlyRevenue);
  }

  const netBalancePredictions = totalRevenuePredictions.map((rev, i) => rev - totalCostPredictions[i]);

  const categoryBreakdown = {};
  categories.forEach((cat) => {
    const avgCost = stats.categoryTotals[cat].cost / (stats.categoryTotals[cat].count || 1);
    const avgRevenue = stats.categoryTotals[cat].revenue / (stats.categoryTotals[cat].count || 1);
    const trend = getCategoryTrend(monthlyData, stats.months, cat);

    categoryBreakdown[cat] = {
      currentAverage: avgCost || avgRevenue,
      predictedTrend: trend,
      recommendation: getRecommendation(cat, trend, avgCost, avgRevenue),
    };
  });

  const insights = [];

  if (stats.trend === "increasing") {
    insights.push("Your overall spending has been increasing recently. Consider reviewing your expenses.");
  } else if (stats.trend === "decreasing") {
    insights.push("Great job! Your spending has been decreasing. Keep up the good financial habits.");
  } else {
    insights.push("Your spending patterns are relatively stable.");
  }

  if (stats.topCategories.length > 0) {
    insights.push(`Your top spending categories are: ${stats.topCategories.join(", ")}.`);
  }

  const avgNetBalance = stats.avgMonthlyRevenue - stats.avgMonthlyCost;
  if (avgNetBalance > 0) {
    insights.push(`You typically save about ${avgNetBalance.toFixed(0)} ₼ per month. Consider increasing savings.`);
  } else if (avgNetBalance < 0) {
    insights.push(`You typically spend ${Math.abs(avgNetBalance).toFixed(0)} ₼ more than you earn. Review your budget.`);
  }

  if (stats.numMonths < 3) {
    insights.push(`Note: Analysis based on ${stats.numMonths} month(s) of data. Predictions improve with more history.`);
  }

  return {
    summary: {
      topSpendingCategories: stats.topCategories,
      averageMonthlySpending: stats.avgMonthlyCost,
      averageMonthlyRevenue: stats.avgMonthlyRevenue,
      spendingTrend: stats.trend,
      totalHistoricalCost: stats.totalCost,
      totalHistoricalRevenue: stats.totalRevenue,
    },
    predictions: {
      months: next3Months,
      costs: categoryPredictions,
      revenue: Object.keys(categoryRevenuePredictions).length > 0 ? categoryRevenuePredictions : undefined,
      totalCost: totalCostPredictions,
      totalRevenue: totalRevenuePredictions,
      netBalance: netBalancePredictions,
    },
    insights,
    categoryBreakdown,
    metadata: {
      analyzedAt: new Date().toISOString(),
      transactionCount: transactions.length,
      monthsAnalyzed: stats.numMonths,
      modelType: "statistical",
    },
  };
};

const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const stddev = (values, avg) => {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, v) => sum + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

/**
 * Detect unusual spending — both category-level monthly spikes and
 * individual outlier transactions, compared against each category's own
 * history. Pure statistics, synchronous, never throws on sparse data.
 */
export const detectAnomalies = (transactions) => {
  const categoryAnomalies = [];
  const transactionAnomalies = [];

  if (!transactions || transactions.length === 0) {
    return { categoryAnomalies, transactionAnomalies, hasAnomalies: false };
  }

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const { monthlyData, categories } = extractFeatures(transactions);
  const priorMonths = Object.keys(monthlyData)
    .filter((m) => m !== currentMonthKey)
    .sort();

  // 1. Category-level monthly anomalies
  categories.forEach((cat) => {
    const priorCosts = priorMonths
      .map((m) => monthlyData[m].categories[cat]?.cost || 0)
      .filter((v) => v > 0);

    if (priorCosts.length < 2) return; // not enough history for this category

    const avg = mean(priorCosts);
    const sd = stddev(priorCosts, avg);
    const currentAmount = monthlyData[currentMonthKey]?.categories[cat]?.cost || 0;

    if (currentAmount <= 5) return; // ignore noise

    const threshold = sd > 0 ? avg + 1.5 * sd : avg * 1.5;
    if (currentAmount > threshold) {
      const highThreshold = sd > 0 ? avg + 2.5 * sd : avg * 2;
      const deviationRatio = avg > 0 ? currentAmount / avg : 0;
      const pctHigher = avg > 0 ? Math.round((currentAmount / avg - 1) * 100) : 0;

      categoryAnomalies.push({
        type: "category",
        category: cat,
        currentAmount,
        averageAmount: avg,
        deviationRatio,
        severity: currentAmount > highThreshold ? "high" : "medium",
        message: `${cat} spending this month (${currentAmount.toFixed(0)} ₼) is ${pctHigher}% higher than your usual ${avg.toFixed(0)} ₼/month.`,
      });
    }
  });

  // 2. Transaction-level outliers
  const historicalByCategory = {};
  transactions.forEach((tx) => {
    if (tx.type !== "cost") return;
    const date = new Date(tx.date);
    if (isNaN(date.getTime())) return;
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (monthKey === currentMonthKey) return;
    const category = tx.category || "Other";
    if (!historicalByCategory[category]) historicalByCategory[category] = [];
    historicalByCategory[category].push(Number(tx.amount) || 0);
  });

  transactions.forEach((tx) => {
    if (tx.type !== "cost") return;
    const date = new Date(tx.date);
    if (isNaN(date.getTime())) return;
    const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (monthKey !== currentMonthKey) return;

    const category = tx.category || "Other";
    const history = historicalByCategory[category] || [];
    if (history.length < 4) return; // not enough baseline

    const avg = mean(history);
    const sd = stddev(history, avg);
    const amount = Number(tx.amount) || 0;
    const threshold = sd > 0 ? avg + 2 * sd : avg * 2;

    if (sd > 0 && amount > threshold) {
      transactionAnomalies.push({
        type: "transaction",
        transactionId: tx.id,
        category,
        amount,
        averageAmount: avg,
        title: tx.title,
        date: tx.date,
        message: `This ${category} transaction (${amount.toFixed(0)} ₼) is unusually large compared to your typical ${avg.toFixed(0)} ₼.`,
      });
    }
  });

  return {
    categoryAnomalies,
    transactionAnomalies,
    hasAnomalies: categoryAnomalies.length > 0 || transactionAnomalies.length > 0,
  };
};

export const saveAnalysis = async (analysis) => {
  try {
    await AsyncStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(analysis));
    return true;
  } catch (error) {
    console.error("Failed to save analysis:", error);
    return false;
  }
};

export const loadAnalysis = async () => {
  try {
    const stored = await AsyncStorage.getItem(LOCAL_STORAGE_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch (error) {
    console.error("Failed to load analysis:", error);
    return null;
  }
};

export const clearAnalysis = async () => {
  try {
    await AsyncStorage.removeItem(LOCAL_STORAGE_KEY);
    return true;
  } catch (error) {
    console.error("Failed to clear analysis:", error);
    return false;
  }
};

export const hasRecentAnalysis = async () => {
  const analysis = await loadAnalysis();
  if (!analysis || !analysis.metadata?.analyzedAt) return false;

  const analyzedAt = new Date(analysis.metadata.analyzedAt);
  const now = new Date();
  const hoursDiff = (now - analyzedAt) / (1000 * 60 * 60);

  return hoursDiff < 24;
};

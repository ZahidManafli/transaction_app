import { useState, useMemo, useEffect } from "react";
import { analyzeFinances, saveAnalysis, loadAnalysis, detectAnomalies } from "../services/mlAnalysis";

// Same per-category colors used by getTransactionIcon below, so the pie chart's
// palette matches the rest of the app. "Other" is given a distinct gray (already
// used elsewhere in this file for axis labels) instead of reusing Markets' green,
// so two adjacent legend entries are never visually identical.
const CATEGORY_COLORS = {
  Markets: "#10b981",
  Transfers: "#dc2626",
  Parking: "#3b82f6",
  Salary: "#eab308",
  Kredit: "#6366f1",
  Enjoyment: "#a855f7",
  Other: "#9ca3af",
};

// Basic trig helpers to hand-draw pie slices as SVG arc paths (no charting library).
const polarToCartesian = (cx, cy, r, angleDeg) => {
  const angleRad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(angleRad), y: cy + r * Math.sin(angleRad) };
};

const describeArcSlice = (cx, cy, r, startAngle, endAngle) => {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
};

export default function TransactionList({ transactions, onDeleteTransaction, currentCard, onToggleIncludeInExpected }) {
  const [filter, setFilter] = useState("all"); // "daily", "weekly", "monthly", "all"
  const [viewMode, setViewMode] = useState("list"); // "list", "graph", or "categories"
  const [transactionTab, setTransactionTab] = useState("current"); // "current", "scheduled", or "analysis"
  const [hoveredMonth, setHoveredMonth] = useState(null); // Index of hovered month
  const [hoveredDay, setHoveredDay] = useState(null); // Index of hovered day for daily graph
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 }); // Mouse position for tooltip
  const [selectedMonth, setSelectedMonth] = useState("all"); // For scheduled tab monthly filter
  const [graphType, setGraphType] = useState("monthly"); // "monthly" or "daily"
  
  // Daily graph selectors
  const now = new Date();
  const [dailyYear, setDailyYear] = useState(now.getFullYear());
  const [dailyMonth, setDailyMonth] = useState(now.getMonth() + 1); // 1-12

  // AI Analysis state
  const [analysisData, setAnalysisData] = useState(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);
  const [analysisViewMode, setAnalysisViewMode] = useState("list"); // "list" or "graph"

  // Load analysis from localStorage when switching to analysis tab
  useEffect(() => {
    if (transactionTab === "analysis") {
      const storedAnalysis = loadAnalysis();
      if (storedAnalysis) {
        setAnalysisData(storedAnalysis);
      }
    }
  }, [transactionTab]);

  // Separate transactions into current and scheduled
  // Current: transactions that have affected the balance (isAffect === true)
  // Scheduled: transactions that are scheduled but not yet affected (scheduled === true && isAffect === false)
  const { currentTransactions, scheduledTransactions } = useMemo(() => {
    const current = transactions.filter(tx => tx.isAffect === true);
    const scheduled = transactions.filter(tx => tx.scheduled === true && tx.isAffect === false);
    return { currentTransactions: current, scheduledTransactions: scheduled };
  }, [transactions]);

  // Use appropriate transaction list based on active tab
  const activeTransactions = transactionTab === "current" ? currentTransactions : scheduledTransactions;

  // Unusual-spending detection — cheap, synchronous statistics, so it's always
  // fresh (unlike the ML analysis below, which only runs on demand).
  const anomalies = useMemo(() => detectAnomalies(currentTransactions), [currentTransactions]);

  // Get unique months from scheduled transactions for dropdown
  const scheduledMonths = useMemo(() => {
    const monthSet = new Set();
    scheduledTransactions.forEach(tx => {
      const txDate = new Date(tx.date);
      const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
      monthSet.add(monthKey);
    });
    return Array.from(monthSet).sort();
  }, [scheduledTransactions]);

  // Filter transactions based on selected period (only for current transactions)
  // For scheduled tab, filter by selected month
  const filteredTransactions = useMemo(() => {
    if (transactionTab === "scheduled") {
      if (selectedMonth === "all") return activeTransactions;
      
      return activeTransactions.filter(tx => {
        const txDate = new Date(tx.date);
        const txMonthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, '0')}`;
        return txMonthKey === selectedMonth;
      });
    }
    
    // Current transactions filtering
    const transactionsToFilter = activeTransactions;
    
    if (filter === "all") return transactionsToFilter;

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    return transactionsToFilter.filter(tx => {
      const txDate = new Date(tx.date);
      const txDateOnly = new Date(txDate.getFullYear(), txDate.getMonth(), txDate.getDate(), 0, 0, 0, 0);
      
      if (filter === "daily") {
        // Today's transactions
        return txDateOnly.getTime() === todayStart.getTime();
      } else if (filter === "weekly") {
        // Last 7 days
        const weekAgo = new Date(todayStart);
        weekAgo.setDate(weekAgo.getDate() - 7);
        return txDateOnly >= weekAgo;
      } else if (filter === "monthly") {
        // Last 30 days
        const monthAgo = new Date(todayStart);
        monthAgo.setDate(monthAgo.getDate() - 30);
        return txDateOnly >= monthAgo;
      }
      return true;
    });
  }, [activeTransactions, filter, transactionTab, selectedMonth]);

  // Calculate total revenue (all revenue - all costs) - only for current transactions
  const totalRevenue = useMemo(() => {
    if (transactionTab === "scheduled") return 0; // Scheduled transactions don't affect totals
    return filteredTransactions.reduce((sum, tx) => {
      if (tx.type === "revenue") {
        return sum + tx.amount;
      } else {
        return sum - tx.amount;
      }
    }, 0);
  }, [filteredTransactions, transactionTab]);

  const formattedRevenue = totalRevenue.toFixed(2).replace(".", ",");

  // Category spending breakdown for the "Categories" pie chart (current tab only).
  // Only counts cost transactions that affect the balance, matching the convention
  // the other graphs already use; respects the same period filter as the list/graph.
  const categoryBreakdown = useMemo(() => {
    if (transactionTab !== "current") return { slices: [], total: 0 };

    const totalsByCategory = new Map();
    filteredTransactions.forEach((tx) => {
      if (tx.type !== "cost") return;
      const category = tx.category || "Other";
      totalsByCategory.set(category, (totalsByCategory.get(category) || 0) + tx.amount);
    });

    const total = Array.from(totalsByCategory.values()).reduce((sum, v) => sum + v, 0);
    const slices = Array.from(totalsByCategory.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        percent: total > 0 ? (amount / total) * 100 : 0,
        color: CATEGORY_COLORS[category] || CATEGORY_COLORS.Other,
      }))
      .sort((a, b) => b.amount - a.amount);

    return { slices, total };
  }, [filteredTransactions, transactionTab]);

  // Calculate expected revenue for scheduled transactions (only include transactions with includeInExpected === true)
  // When a month is selected, include all transactions up to and including that month
  const expectedRevenue = useMemo(() => {
    if (transactionTab !== "scheduled") return { revenue: 0, cost: 0, net: 0 };
    
    // Filter scheduled transactions based on selected month
    let transactionsToCalculate = scheduledTransactions;
    
    if (selectedMonth !== "all") {
      // Parse the selected month to get year and month
      const [selectedYear, selectedMonthNum] = selectedMonth.split('-').map(Number);
      const selectedMonthDate = new Date(selectedYear, selectedMonthNum - 1, 1);
      
      // Include all transactions up to and including the selected month
      transactionsToCalculate = scheduledTransactions.filter(tx => {
        const txDate = new Date(tx.date);
        const txMonthDate = new Date(txDate.getFullYear(), txDate.getMonth(), 1);
        return txMonthDate <= selectedMonthDate;
      });
    }
    
    return transactionsToCalculate.reduce((acc, tx) => {
      // Only include transactions that are marked to be included in expected revenue
      if (tx.includeInExpected !== false) {
      if (tx.type === "revenue") {
        acc.revenue += tx.amount;
      } else {
        acc.cost += tx.amount;
      }
      acc.net = acc.revenue - acc.cost;
      }
      return acc;
    }, { revenue: 0, cost: 0, net: 0 });
  }, [scheduledTransactions, transactionTab, selectedMonth]);

  // Calculate projected balance after scheduled transactions
  const projectedBalance = useMemo(() => {
    if (!currentCard || transactionTab !== "scheduled") return null;
    const currentBalance = currentCard.amount || 0;
    return currentBalance + expectedRevenue.net;
  }, [currentCard, expectedRevenue.net, transactionTab]);

  // Process monthly data for graph - current transactions
  const monthlyData = useMemo(() => {
    const monthlyMap = new Map();
    
    currentTransactions.forEach(tx => {
      const date = new Date(tx.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monthName = date.toLocaleString('default', { month: 'short' });
      const year = date.getFullYear();
      const monthLabel = `${monthName} ${year}`;
      
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, {
          month: monthLabel,
          cost: 0,
          revenue: 0,
          netRevenue: 0
        });
      }
      
      const monthData = monthlyMap.get(monthKey);
      if (tx.type === "cost") {
        monthData.cost += tx.amount;
      } else {
        monthData.revenue += tx.amount;
      }
    });
    
    // Calculate net revenue (revenue - cost) for each month
    monthlyMap.forEach((data) => {
      data.netRevenue = data.revenue - data.cost;
    });
    
    // Sort by month key and return array
    const sortedData = Array.from(monthlyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, data]) => data);
    
    // Calculate cumulative total revenue
    let runningTotal = 0;
    sortedData.forEach((data) => {
      runningTotal += data.netRevenue;
      data.totalRevenue = runningTotal;
    });
    
    return sortedData;
  }, [currentTransactions]);

  // Process monthly data for scheduled transactions graph
  const scheduledMonthlyData = useMemo(() => {
    const monthlyMap = new Map();
    
    scheduledTransactions.forEach(tx => {
      const date = new Date(tx.date);
      const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const monthName = date.toLocaleString('default', { month: 'short' });
      const year = date.getFullYear();
      const monthLabel = `${monthName} ${year}`;
      
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, {
          month: monthLabel,
          cost: 0,
          revenue: 0,
          netRevenue: 0
        });
      }
      
      const monthData = monthlyMap.get(monthKey);
      if (tx.type === "cost") {
        monthData.cost += tx.amount;
      } else {
        monthData.revenue += tx.amount;
      }
    });
    
    // Calculate net revenue (revenue - cost) for each month
    monthlyMap.forEach((data) => {
      data.netRevenue = data.revenue - data.cost;
    });
    
    // Sort by month key and return array
    const sortedData = Array.from(monthlyMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, data]) => data);
    
    // Calculate cumulative total revenue
    let runningTotal = 0;
    sortedData.forEach((data) => {
      runningTotal += data.netRevenue;
      data.totalRevenue = runningTotal;
    });
    
    return sortedData;
  }, [scheduledTransactions]);

  // Get available years from transactions for daily graph
  const availableYears = useMemo(() => {
    const yearSet = new Set();
    const allTx = transactionTab === "current" ? currentTransactions : scheduledTransactions;
    allTx.forEach(tx => {
      const date = new Date(tx.date);
      yearSet.add(date.getFullYear());
    });
    // Add current year if not present
    yearSet.add(new Date().getFullYear());
    return Array.from(yearSet).sort((a, b) => b - a); // Descending
  }, [currentTransactions, scheduledTransactions, transactionTab]);

  // Process daily data for graph - excludes Salary and Kredit categories
  const dailyData = useMemo(() => {
    const dailyMap = new Map();
    const allTx = transactionTab === "current" ? currentTransactions : scheduledTransactions;
    
    // Filter by selected year/month and exclude Salary and Kredit
    const filteredTx = allTx.filter(tx => {
      const date = new Date(tx.date);
      const matchesYearMonth = date.getFullYear() === dailyYear && (date.getMonth() + 1) === dailyMonth;
      const isExcludedCategory = tx.category === "Salary" || tx.category === "Kredit";
      return matchesYearMonth && !isExcludedCategory;
    });
    
    // Get number of days in the selected month
    const daysInMonth = new Date(dailyYear, dailyMonth, 0).getDate();
    
    // Initialize all days
    for (let day = 1; day <= daysInMonth; day++) {
      dailyMap.set(day, {
        day: day,
        cost: 0,
        revenue: 0,
        netRevenue: 0
      });
    }
    
    // Populate with transaction data
    filteredTx.forEach(tx => {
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
    
    // Calculate net revenue for each day
    dailyMap.forEach((data) => {
      data.netRevenue = data.revenue - data.cost;
    });
    
    return Array.from(dailyMap.values());
  }, [currentTransactions, scheduledTransactions, transactionTab, dailyYear, dailyMonth]);

  // Day-by-day cost totals for the Calendar heatmap. Unlike `dailyData` above,
  // this intentionally includes ALL cost transactions (Salary is revenue so it
  // never applies here anyway, but Kredit is NOT excluded) since the heatmap is
  // about total daily spending intensity, not just discretionary cash flow.
  const heatmapDailyCost = useMemo(() => {
    const dailyMap = new Map();
    const daysInMonth = new Date(dailyYear, dailyMonth, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      dailyMap.set(day, 0);
    }
    currentTransactions.forEach((tx) => {
      if (tx.type !== "cost") return;
      const date = new Date(tx.date);
      if (date.getFullYear() !== dailyYear || date.getMonth() + 1 !== dailyMonth) return;
      dailyMap.set(date.getDate(), (dailyMap.get(date.getDate()) || 0) + tx.amount);
    });
    return Array.from(dailyMap.entries()).map(([day, cost]) => ({ day, cost }));
  }, [currentTransactions, dailyYear, dailyMonth]);

  // Get active monthly data based on tab
  const activeMonthlyData = transactionTab === "current" ? monthlyData : scheduledMonthlyData;

  // Get icon and background color based on category
  const getTransactionIcon = (category, type) => {
    if (category === "Markets") {
      // Shopping cart icon for markets
      return (
        <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.293 1.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      );
    } else if (category === "Transfers") {
      // Stylized transfer icon
      return (
        <div className="w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="4" y="6" width="16" height="12" rx="1" stroke="#dc2626" strokeWidth="2" fill="none"/>
            <path d="M8 10h8M8 14h6" stroke="#dc2626" strokeWidth="2" strokeLinecap="round"/>
            <path d="M12 6v12" stroke="#dc2626" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </div>
      );
    } else if (category === "Parking") {
      // Parking/P car icon
      return (
        <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="3" y="4" width="18" height="16" rx="2" stroke="#3b82f6" strokeWidth="2" fill="none"/>
            <path d="M8 4v16M8 8h8" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round"/>
            <circle cx="14" cy="14" r="2" stroke="#3b82f6" strokeWidth="2" fill="none"/>
          </svg>
        </div>
      );
    } else if (category === "Salary") {
      // Money/dollar icon for salary
      return (
        <div className="w-10 h-10 rounded-lg bg-yellow-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 110 7H6" stroke="#eab308" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      );
    } else if (category === "Kredit") {
      // Credit card icon for kredit
      return (
        <div className="w-10 h-10 rounded-lg bg-indigo-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <rect x="1" y="4" width="22" height="16" rx="2" stroke="#6366f1" strokeWidth="2" fill="none"/>
            <path d="M1 10h22" stroke="#6366f1" strokeWidth="2" strokeLinecap="round"/>
            <circle cx="7" cy="15" r="1.5" fill="#6366f1"/>
            <circle cx="11" cy="15" r="1.5" fill="#6366f1"/>
          </svg>
        </div>
      );
    } else if (category === "Enjoyment") {
      // Entertainment/star icon for enjoyment
      return (
        <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" stroke="#a855f7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      );
    } else {
      // Hexagonal icon for other categories
      return (
        <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L2 7v10l10 5 10-5V7L12 2z" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
      );
    }
  };

  // Parse date to extract time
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

  // Format date for current transactions: "19 December 18:00"
  const formatDateWithTime = (dateString) => {
    try {
      const date = new Date(dateString);
      const day = date.getDate();
      const monthName = date.toLocaleString('default', { month: 'long' });
      const time = formatTime(dateString);
      return `${day} ${monthName} ${time}`;
    } catch {
      return dateString;
    }
  };

  // Render Monthly Line Graph Component
  const renderMonthlyGraph = (data) => {
    if (data.length === 0) {
      return <div className="text-center text-gray-500 py-8">No data available for graph</div>;
    }

    // Calculate max and min values for scaling (netRevenue and totalRevenue can be negative)
    const allValues = data.flatMap(d => [d.cost, d.revenue, d.netRevenue, d.totalRevenue]);
    const maxValue = Math.max(...allValues, 1);
    const minValue = Math.min(...allValues, 0);
    const valueRange = maxValue - minValue || 1;
    
    const graphHeight = 300;
    const graphWidth = Math.max(400, data.length * 80);
    const padding = 50;
    const chartHeight = graphHeight - padding * 2;
    const chartWidth = graphWidth - padding * 2;

    // Helper function to calculate Y position (handles negative values)
    const getYPosition = (value) => {
      const normalizedValue = (value - minValue) / valueRange;
      return padding + chartHeight - (normalizedValue * chartHeight);
    };

    // Calculate points for lines
    const costPoints = data.map((d, i) => {
      const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.cost);
      return { x, y };
    });

    const revenuePoints = data.map((d, i) => {
      const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.revenue);
      return { x, y };
    });

    const netRevenuePoints = data.map((d, i) => {
      const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.netRevenue);
      return { x, y };
    });

    const totalRevenuePoints = data.map((d, i) => {
      const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.totalRevenue);
      return { x, y };
    });

    // Create path strings
    const costPath = costPoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const revenuePath = revenuePoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const netRevenuePath = netRevenuePoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const totalRevenuePath = totalRevenuePoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const handlePointHover = (monthIndex, event) => {
      setHoveredMonth(monthIndex);
      setMousePosition({
        x: event.clientX,
        y: event.clientY
      });
    };

    const handlePointLeave = () => {
      setHoveredMonth(null);
    };

    return (
      <div className="w-full relative">
        <div className="flex justify-center mb-4">
          <div className="flex gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-red-600"></div>
              <span className="text-sm text-gray-700">Spending</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-yellow-500"></div>
              <span className="text-sm text-gray-700">Money Added</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-blue-600"></div>
              <span className="text-sm text-gray-700">Net Revenue</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-green-600"></div>
              <span className="text-sm text-gray-700">Total Revenue</span>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto relative">
          <svg 
            viewBox={`0 0 ${graphWidth} ${graphHeight}`} 
            className="w-full h-80"
            preserveAspectRatio="none"
            onMouseLeave={handlePointLeave}
          >
            {/* Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padding + chartHeight - (ratio * chartHeight);
              return (
                <line
                  key={ratio}
                  x1={padding}
                  y1={y}
                  x2={padding + chartWidth}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeWidth="1"
                />
              );
            })}

            {/* Cost line */}
            <path
              d={costPath}
              fill="none"
              stroke="#dc2626"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            
            {/* Revenue line (Money Added) - Yellow */}
            <path
              d={revenuePath}
              fill="none"
              stroke="#eab308"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Net Revenue line - Blue */}
            <path
              d={netRevenuePath}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Total Revenue line - Green */}
            <path
              d={totalRevenuePath}
              fill="none"
              stroke="#10b981"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Zero line (for reference when net revenue is negative) */}
            {minValue < 0 && (
              <line
                x1={padding}
                y1={getYPosition(0)}
                x2={padding + chartWidth}
                y2={getYPosition(0)}
                stroke="#9ca3af"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            )}

            {/* Cost points */}
            {costPoints.map((point, i) => (
              <circle
                key={`cost-${i}`}
                cx={point.x}
                cy={point.y}
                r="5"
                fill="#dc2626"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* Revenue points (Money Added) - Yellow */}
            {revenuePoints.map((point, i) => (
              <circle
                key={`revenue-${i}`}
                cx={point.x}
                cy={point.y}
                r="5"
                fill="#eab308"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* Net Revenue points - Blue */}
            {netRevenuePoints.map((point, i) => (
              <circle
                key={`netRevenue-${i}`}
                cx={point.x}
                cy={point.y}
                r="5"
                fill="#2563eb"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* Total Revenue points - Green */}
            {totalRevenuePoints.map((point, i) => (
              <circle
                key={`totalRevenue-${i}`}
                cx={point.x}
                cy={point.y}
                r="5"
                fill="#10b981"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* X-axis labels */}
            {data.map((d, i) => {
              const x = padding + (i / (data.length - 1 || 1)) * chartWidth;
              return (
                <text
                  key={i}
                  x={x}
                  y={graphHeight - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#6b7280"
                >
                  {d.month}
                </text>
              );
            })}

            {/* Y-axis labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const value = minValue + (valueRange * ratio);
              const y = getYPosition(value);
              return (
                <text
                  key={ratio}
                  x={padding - 5}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#6b7280"
                >
                  {value.toFixed(0)}
                </text>
              );
            })}
          </svg>
          
          {/* Tooltip */}
          {hoveredMonth !== null && data[hoveredMonth] && (
            <div
              className="fixed bg-white border border-gray-300 rounded-lg shadow-lg p-3 z-50 pointer-events-none"
              style={{
                left: `${mousePosition.x + 15}px`,
                top: `${mousePosition.y - 10}px`,
                transform: 'translateY(-50%)',
                minWidth: '180px',
                maxWidth: '220px'
              }}
            >
              <div className="font-semibold text-gray-900 mb-2 border-b pb-2">
                {data[hoveredMonth].month}
              </div>
              <div className="text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-600">Spending:</span>
                  <span className="text-red-600 font-semibold">{data[hoveredMonth].cost.toFixed(2)} ₼</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Money Added:</span>
                  <span className="text-yellow-600 font-semibold">{data[hoveredMonth].revenue.toFixed(2)} ₼</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Net Revenue:</span>
                  <span className={`font-semibold ${data[hoveredMonth].netRevenue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {data[hoveredMonth].netRevenue.toFixed(2)} ₼
                  </span>
                </div>
                <div className="flex justify-between border-t pt-1 mt-1">
                  <span className="text-gray-600 font-semibold">Total Revenue:</span>
                  <span className={`font-semibold ${data[hoveredMonth].totalRevenue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {data[hoveredMonth].totalRevenue.toFixed(2)} ₼
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
          {data.map((d, i) => (
            <div key={i} className="bg-white p-3 rounded-lg">
              <div className="font-semibold text-gray-900">{d.month}</div>
              <div className="text-red-600 mt-1">Spending: {d.cost.toFixed(2)} ₼</div>
              <div className="text-yellow-600">Money Added: {d.revenue.toFixed(2)} ₼</div>
              <div className={`mt-1 ${d.netRevenue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                Net Revenue: {d.netRevenue.toFixed(2)} ₼
              </div>
              <div className={`mt-1 font-semibold ${d.totalRevenue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                Total Revenue: {d.totalRevenue.toFixed(2)} ₼
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render Daily Line Graph Component
  const renderDailyGraph = () => {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                        'July', 'August', 'September', 'October', 'November', 'December'];
    
    // Check if there's any data
    const hasData = dailyData.some(d => d.cost > 0 || d.revenue > 0);
    
    if (!hasData) {
  return (
        <div className="text-center text-gray-500 py-8">
          No data available for {monthNames[dailyMonth - 1]} {dailyYear} (excluding Salary and Kredit)
        </div>
      );
    }

    // Calculate max and min values for scaling
    const allValues = dailyData.flatMap(d => [d.cost, d.revenue, d.netRevenue]);
    const maxValue = Math.max(...allValues, 1);
    const minValue = Math.min(...allValues, 0);
    const valueRange = maxValue - minValue || 1;
    
    const graphHeight = 300;
    const graphWidth = Math.max(600, dailyData.length * 25);
    const padding = 50;
    const chartHeight = graphHeight - padding * 2;
    const chartWidth = graphWidth - padding * 2;

    // Helper function to calculate Y position (handles negative values)
    const getYPosition = (value) => {
      const normalizedValue = (value - minValue) / valueRange;
      return padding + chartHeight - (normalizedValue * chartHeight);
    };

    // Calculate points for lines
    const costPoints = dailyData.map((d, i) => {
      const x = padding + (i / (dailyData.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.cost);
      return { x, y };
    });

    const revenuePoints = dailyData.map((d, i) => {
      const x = padding + (i / (dailyData.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.revenue);
      return { x, y };
    });

    const netRevenuePoints = dailyData.map((d, i) => {
      const x = padding + (i / (dailyData.length - 1 || 1)) * chartWidth;
      const y = getYPosition(d.netRevenue);
      return { x, y };
    });

    // Create path strings
    const costPath = costPoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const revenuePath = revenuePoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const netRevenuePath = netRevenuePoints.map((p, i) => 
      `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`
    ).join(' ');

    const handlePointHover = (dayIndex, event) => {
      setHoveredDay(dayIndex);
      setMousePosition({
        x: event.clientX,
        y: event.clientY
      });
    };

    const handlePointLeave = () => {
      setHoveredDay(null);
    };

    return (
      <div className="w-full relative">
        <div className="flex justify-center mb-4">
          <div className="flex gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-red-600"></div>
              <span className="text-sm text-gray-700">Spending</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-yellow-500"></div>
              <span className="text-sm text-gray-700">Money Added</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-0.5 bg-blue-600"></div>
              <span className="text-sm text-gray-700">Net Revenue</span>
            </div>
          </div>
        </div>
        <p className="text-center text-xs text-gray-500 mb-4">
          Note: Salary and Kredit transactions are excluded from this view
        </p>
        <div className="overflow-x-auto relative">
          <svg 
            viewBox={`0 0 ${graphWidth} ${graphHeight}`} 
            className="w-full h-80"
            preserveAspectRatio="none"
            onMouseLeave={handlePointLeave}
          >
            {/* Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const y = padding + chartHeight - (ratio * chartHeight);
              return (
                <line
                  key={ratio}
                  x1={padding}
                  y1={y}
                  x2={padding + chartWidth}
                  y2={y}
                  stroke="#e5e7eb"
                  strokeWidth="1"
                />
              );
            })}

            {/* Cost line */}
            <path
              d={costPath}
              fill="none"
              stroke="#dc2626"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            
            {/* Revenue line (Money Added) - Yellow */}
            <path
              d={revenuePath}
              fill="none"
              stroke="#eab308"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Net Revenue line - Blue */}
            <path
              d={netRevenuePath}
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Zero line (for reference when net revenue is negative) */}
            {minValue < 0 && (
              <line
                x1={padding}
                y1={getYPosition(0)}
                x2={padding + chartWidth}
                y2={getYPosition(0)}
                stroke="#9ca3af"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            )}

            {/* Cost points */}
            {costPoints.map((point, i) => (
              <circle
                key={`cost-${i}`}
                cx={point.x}
                cy={point.y}
                r="4"
                fill="#dc2626"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* Revenue points (Money Added) - Yellow */}
            {revenuePoints.map((point, i) => (
              <circle
                key={`revenue-${i}`}
                cx={point.x}
                cy={point.y}
                r="4"
                fill="#eab308"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* Net Revenue points - Blue */}
            {netRevenuePoints.map((point, i) => (
              <circle
                key={`netRevenue-${i}`}
                cx={point.x}
                cy={point.y}
                r="4"
                fill="#2563eb"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseMove={(e) => handlePointHover(i, e)}
              />
            ))}

            {/* X-axis labels (show every 5th day to avoid crowding) */}
            {dailyData.map((d, i) => {
              if (i % 5 === 0 || i === dailyData.length - 1) {
                const x = padding + (i / (dailyData.length - 1 || 1)) * chartWidth;
                return (
                  <text
                    key={i}
                    x={x}
                    y={graphHeight - 10}
                    textAnchor="middle"
                    fontSize="10"
                    fill="#6b7280"
                  >
                    {d.day}
                  </text>
                );
              }
              return null;
            })}

            {/* Y-axis labels */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
              const value = minValue + (valueRange * ratio);
              const y = getYPosition(value);
              return (
                <text
                  key={ratio}
                  x={padding - 5}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#6b7280"
                >
                  {value.toFixed(0)}
                </text>
              );
            })}
          </svg>
          
          {/* Tooltip */}
          {hoveredDay !== null && dailyData[hoveredDay] && (
            <div
              className="fixed bg-white border border-gray-300 rounded-lg shadow-lg p-3 z-50 pointer-events-none"
              style={{
                left: `${mousePosition.x + 15}px`,
                top: `${mousePosition.y - 10}px`,
                transform: 'translateY(-50%)',
                minWidth: '180px',
                maxWidth: '220px'
              }}
            >
              <div className="font-semibold text-gray-900 mb-2 border-b pb-2">
                Day {dailyData[hoveredDay].day}
              </div>
              <div className="text-sm space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-600">Spending:</span>
                  <span className="text-red-600 font-semibold">{dailyData[hoveredDay].cost.toFixed(2)} ₼</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Money Added:</span>
                  <span className="text-yellow-600 font-semibold">{dailyData[hoveredDay].revenue.toFixed(2)} ₼</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Net Revenue:</span>
                  <span className={`font-semibold ${dailyData[hoveredDay].netRevenue >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {dailyData[hoveredDay].netRevenue.toFixed(2)} ₼
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  // Main render graph function
  const renderGraph = () => {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                        'July', 'August', 'September', 'October', 'November', 'December'];
    
    return (
      <div className="w-full">
        {/* Graph Type Toggle */}
        <div className="flex gap-2 mb-4 justify-center">
          <button
            onClick={() => setGraphType("monthly")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              graphType === "monthly"
                ? "bg-blue-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setGraphType("daily")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              graphType === "daily"
                ? "bg-blue-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100 border border-gray-200"
            }`}
          >
            Daily
          </button>
        </div>

        {/* Daily Graph Selectors */}
        {graphType === "daily" && (
          <div className="flex gap-4 mb-4 justify-center items-center">
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">Year:</label>
              <select
                value={dailyYear}
                onChange={(e) => setDailyYear(Number(e.target.value))}
                className="border border-gray-300 p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-sm"
              >
                {availableYears.map(year => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-gray-700">Month:</label>
              <select
                value={dailyMonth}
                onChange={(e) => setDailyMonth(Number(e.target.value))}
                className="border border-gray-300 p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white text-sm"
              >
                {monthNames.map((month, i) => (
                  <option key={i + 1} value={i + 1}>{month}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Render appropriate graph */}
        {graphType === "monthly" ? renderMonthlyGraph(activeMonthlyData) : renderDailyGraph()}
      </div>
    );
  };

  // Render the "unusual spending" section — always visible on the Analysis tab,
  // independent of whether the user has run a full ML analysis.
  const renderAnomalies = () => {
    const { categoryAnomalies, transactionAnomalies, hasAnomalies } = anomalies;

    return (
      <div className="p-2 pb-0">
        <h3 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
            <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
          </svg>
          Unusual Spending
        </h3>

        {!hasAnomalies ? (
          <div className="bg-green-50 border border-green-200 rounded-lg p-3 mb-3 text-sm text-green-700">
            No unusual spending detected this month.
          </div>
        ) : (
          <div className="space-y-2 mb-3">
            {categoryAnomalies.map((a, i) => (
              <div
                key={`cat-${i}`}
                className={`rounded-lg p-3 border flex items-start gap-2 ${
                  a.severity === "high"
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-amber-50 border-amber-200 text-amber-700"
                }`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="12"/>
                  <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <span className="text-sm">{a.message}</span>
              </div>
            ))}
            {transactionAnomalies.map((a, i) => (
              <div
                key={`tx-${i}`}
                className="rounded-lg p-3 border bg-amber-50 border-amber-200 text-amber-700 flex items-start gap-2"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="12"/>
                  <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <span className="text-sm">
                  <span className="font-medium">{a.title}:</span> {a.message}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Handle new analysis request
  const handleNewAnalysis = async () => {
    setAnalysisLoading(true);
    setAnalysisError(null);
    
    try {
      // Use all transactions (both current and scheduled) for analysis
      const analysis = await analyzeFinances(transactions);
      saveAnalysis(analysis);
      setAnalysisData(analysis);
    } catch (error) {
      setAnalysisError(error.message);
    } finally {
      setAnalysisLoading(false);
    }
  };

  // Render AI Analysis Tab
  const renderAnalysis = () => {
    // Loading state
    if (analysisLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-12">
          <div className="w-12 h-12 border-4 border-purple-200 border-t-purple-600 rounded-full animate-spin mb-4"></div>
          <p className="text-gray-600 font-medium">Analyzing your finances...</p>
          <p className="text-gray-400 text-sm mt-2">This may take a few seconds</p>
        </div>
      );
    }

    // Error state
    if (analysisError) {
      return (
        <div className="p-4">
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-2 text-red-700 font-medium mb-2">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              Analysis Error
            </div>
            <p className="text-red-600 text-sm">{analysisError}</p>
          </div>
          <button
            onClick={handleNewAnalysis}
            className="w-full px-4 py-3 bg-purple-600 text-white rounded-lg font-medium hover:bg-purple-700 transition-colors cursor-pointer"
          >
            Try Again
          </button>
        </div>
      );
    }

    // No data state
    if (!analysisData) {
      return (
        <div className="flex flex-col items-center justify-center py-12 px-4">
          <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mb-4">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
              <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Local ML Analysis</h3>
          <p className="text-gray-500 text-center text-sm mb-6 max-w-md">
            Analyze your spending patterns using a local machine learning model. Runs entirely in your browser - no API costs, full privacy.
          </p>
          <button
            onClick={handleNewAnalysis}
            disabled={transactions.length === 0}
            className={`px-6 py-3 rounded-lg font-medium transition-colors cursor-pointer ${
              transactions.length === 0
                ? "bg-gray-200 text-gray-500 cursor-not-allowed"
                : "bg-purple-600 text-white hover:bg-purple-700"
            }`}
          >
            {transactions.length === 0 ? "No transactions to analyze" : "Analyze My Finances"}
          </button>
          {transactions.length === 0 && (
            <p className="text-gray-400 text-xs mt-3">Add some transactions first to use ML analysis</p>
          )}
        </div>
      );
    }

    // Display analysis results
    return (
      <div className="space-y-4 p-2">
        {/* Header with refresh button */}
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-gray-900">Financial Analysis</h3>
            {analysisData.metadata?.analyzedAt && (
              <p className="text-xs text-gray-500">
                Last analyzed: {new Date(analysisData.metadata.analyzedAt).toLocaleString()}
              </p>
            )}
          </div>
          <button
            onClick={handleNewAnalysis}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 transition-colors cursor-pointer flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
            </svg>
            New Analysis
          </button>
        </div>

        {/* List/Graph View Toggle */}
        <div className="flex gap-2">
          <button
            onClick={() => setAnalysisViewMode("list")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              analysisViewMode === "list"
                ? "bg-purple-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            List
          </button>
          <button
            onClick={() => setAnalysisViewMode("graph")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              analysisViewMode === "graph"
                ? "bg-purple-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            Graph
          </button>
        </div>

        {/* Graph View */}
        {analysisViewMode === "graph" && analysisData.predictions && (
          <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
            <h4 className="font-semibold text-gray-900 mb-4">3-Month Predictions Chart</h4>
            {(() => {
              const predictions = analysisData.predictions;
              const months = predictions.months || [];
              const costs = predictions.totalCost || [];
              const revenues = predictions.totalRevenue || [];
              const netBalance = predictions.netBalance || [];
              
              // Calculate predicted balances
              const currentBalance = currentCard?.amount ?? 0;
              const predictedBalances = months.map((_, i) => {
                let balance = currentBalance;
                for (let j = 0; j <= i; j++) {
                  balance += netBalance[j] || 0;
                }
                return balance;
              });
              
              // Find max value for scaling
              const allValues = [...costs, ...revenues, ...predictedBalances.map(Math.abs)];
              const maxValue = Math.max(...allValues, 100);
              
              const width = 500;
              const height = 300;
              const padding = 50;
              const chartWidth = width - padding * 2;
              const chartHeight = height - padding * 2;
              
              // Calculate points
              const getX = (i) => padding + (i * chartWidth) / (months.length - 1 || 1);
              const getY = (val) => padding + chartHeight - (val / maxValue) * chartHeight;
              
              // Create path for lines
              const createPath = (values) => {
                if (values.length === 0) return "";
                return values.map((v, i) => {
                  const x = getX(i);
                  const y = getY(v);
                  return i === 0 ? `M ${x} ${y}` : `L ${x} ${y}`;
                }).join(" ");
              };
              
              return (
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full max-w-lg mx-auto">
                  {/* Grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => (
                    <g key={i}>
                      <line
                        x1={padding}
                        y1={padding + chartHeight * (1 - ratio)}
                        x2={width - padding}
                        y2={padding + chartHeight * (1 - ratio)}
                        stroke="#e5e7eb"
                        strokeDasharray="4"
                      />
                      <text
                        x={padding - 5}
                        y={padding + chartHeight * (1 - ratio) + 4}
                        textAnchor="end"
                        fontSize="10"
                        fill="#6b7280"
                      >
                        {(maxValue * ratio).toFixed(0)}
                      </text>
                    </g>
                  ))}
                  
                  {/* X-axis labels */}
                  {months.map((month, i) => (
                    <text
                      key={i}
                      x={getX(i)}
                      y={height - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#6b7280"
                    >
                      {month}
                    </text>
                  ))}
                  
                  {/* Cost line (red) */}
                  <path
                    d={createPath(costs)}
                    fill="none"
                    stroke="#dc2626"
                    strokeWidth="2"
                  />
                  {costs.map((v, i) => (
                    <circle key={`cost-${i}`} cx={getX(i)} cy={getY(v)} r="4" fill="#dc2626" />
                  ))}
                  
                  {/* Revenue line (green) */}
                  <path
                    d={createPath(revenues)}
                    fill="none"
                    stroke="#16a34a"
                    strokeWidth="2"
                  />
                  {revenues.map((v, i) => (
                    <circle key={`rev-${i}`} cx={getX(i)} cy={getY(v)} r="4" fill="#16a34a" />
                  ))}
                  
                  {/* Predicted Balance line (blue) */}
                  <path
                    d={createPath(predictedBalances.map(v => Math.max(0, v)))}
                    fill="none"
                    stroke="#2563eb"
                    strokeWidth="2"
                    strokeDasharray="5,5"
                  />
                  {predictedBalances.map((v, i) => (
                    <circle key={`bal-${i}`} cx={getX(i)} cy={getY(Math.max(0, v))} r="4" fill="#2563eb" />
                  ))}
                </svg>
              );
            })()}
            
            {/* Legend */}
            <div className="flex justify-center gap-6 mt-4 text-sm">
              <div className="flex items-center gap-2">
                <div className="w-4 h-0.5 bg-red-600"></div>
                <span className="text-gray-600">Cost</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-0.5 bg-green-600"></div>
                <span className="text-gray-600">Revenue</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-0.5 bg-blue-600 border-dashed"></div>
                <span className="text-gray-600">Predicted Balance</span>
              </div>
            </div>
            
            {/* Values Table */}
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 text-gray-600">Month</th>
                    <th className="text-right py-2 text-red-600">Cost</th>
                    <th className="text-right py-2 text-green-600">Revenue</th>
                    <th className="text-right py-2 text-blue-600">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {analysisData.predictions.months?.map((month, i) => {
                    const currentBalance = currentCard?.amount ?? 0;
                    let predictedBalance = currentBalance;
                    for (let j = 0; j <= i; j++) {
                      predictedBalance += analysisData.predictions.netBalance?.[j] || 0;
                    }
                    return (
                      <tr key={i} className="border-b border-gray-100">
                        <td className="py-2 font-medium">{month}</td>
                        <td className="text-right text-red-600">{analysisData.predictions.totalCost?.[i]?.toFixed(0) || 0} ₼</td>
                        <td className="text-right text-green-600">{analysisData.predictions.totalRevenue?.[i]?.toFixed(0) || 0} ₼</td>
                        <td className={`text-right font-semibold ${predictedBalance >= 0 ? 'text-blue-600' : 'text-red-600'}`}>
                          {predictedBalance.toFixed(0)} ₼
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* List View - Summary Section */}
        {analysisViewMode === "list" && analysisData.summary && (
          <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
            <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
                <path d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
                <path d="M9 12l2 2 4-4"/>
              </svg>
              Summary
            </h4>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-gray-500">Avg. Monthly Spending:</span>
                <p className="font-semibold text-red-600">
                  {analysisData.summary.averageMonthlySpending?.toFixed(2) || '0.00'} ₼
                </p>
              </div>
              <div>
                <span className="text-gray-500">Avg. Monthly Revenue:</span>
                <p className="font-semibold text-green-600">
                  {analysisData.summary.averageMonthlyRevenue?.toFixed(2) || '0.00'} ₼
                </p>
              </div>
              {analysisData.summary.spendingTrend && (
                <div className="col-span-2">
                  <span className="text-gray-500">Spending Trend:</span>
                  <p className={`font-semibold ${
                    analysisData.summary.spendingTrend === 'increasing' ? 'text-red-600' :
                    analysisData.summary.spendingTrend === 'decreasing' ? 'text-green-600' : 'text-gray-600'
                  }`}>
                    {analysisData.summary.spendingTrend.charAt(0).toUpperCase() + analysisData.summary.spendingTrend.slice(1)}
                  </p>
                </div>
              )}
              {analysisData.summary.topSpendingCategories && (
                <div className="col-span-2">
                  <span className="text-gray-500">Top Spending Categories:</span>
                  <div className="flex flex-wrap gap-2 mt-1">
                    {analysisData.summary.topSpendingCategories.map((cat, i) => (
                      <span key={i} className="px-2 py-1 bg-purple-100 text-purple-700 rounded text-xs font-medium">
                        {cat}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Predictions Section */}
        {analysisViewMode === "list" && analysisData.predictions && (
          <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
            <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
                <path d="M22 12h-4l-3 9L9 3l-3 9H2"/>
              </svg>
              3-Month Predictions
            </h4>
            
            {/* Monthly Totals with Predicted Balance */}
            {analysisData.predictions.months && (
              <div className="mb-4">
                <div className="grid grid-cols-3 gap-2 text-center text-sm">
                  {analysisData.predictions.months.map((month, i) => {
                    // Calculate predicted balance: current balance + cumulative net
                    const currentBalance = currentCard?.amount ?? 0;
                    let predictedBalance = currentBalance;
                    for (let j = 0; j <= i; j++) {
                      predictedBalance += analysisData.predictions.netBalance?.[j] || 0;
                    }
                    
                    return (
                      <div key={i} className="bg-gray-50 p-3 rounded-lg">
                        <p className="text-gray-600 font-medium mb-2">{month}</p>
                        {analysisData.predictions.totalCost && (
                          <p className="text-red-600 text-xs">
                            Cost: {analysisData.predictions.totalCost[i]?.toFixed(0) || '0'} ₼
                          </p>
                        )}
                        {analysisData.predictions.totalRevenue && (
                          <p className="text-green-600 text-xs">
                            Revenue: {analysisData.predictions.totalRevenue[i]?.toFixed(0) || '0'} ₼
                          </p>
                        )}
                        {analysisData.predictions.netBalance && (
                          <p className={`text-xs mt-1 ${
                            analysisData.predictions.netBalance[i] >= 0 ? 'text-green-700' : 'text-red-700'
                          }`}>
                            Net: {analysisData.predictions.netBalance[i]?.toFixed(0) || '0'} ₼
                          </p>
                        )}
                        {/* Predicted Balance */}
                        <div className="border-t border-gray-200 mt-2 pt-2">
                          <p className={`font-bold text-sm ${
                            predictedBalance >= 0 ? 'text-blue-600' : 'text-red-600'
                          }`}>
                            Balance: {predictedBalance.toFixed(0)} ₼
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* Current Balance Reference */}
                <div className="mt-3 text-center text-xs text-gray-500">
                  Current Balance: {(currentCard?.amount ?? 0).toFixed(2)} ₼
                </div>
              </div>
            )}

            {/* Category Predictions */}
            {analysisData.predictions.costs && Object.keys(analysisData.predictions.costs).length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-gray-700 mb-2">Predicted Costs by Category:</p>
                <div className="space-y-2">
                  {Object.entries(analysisData.predictions.costs).map(([category, values]) => (
                    <div key={category} className="flex items-center justify-between text-sm bg-red-50 p-2 rounded">
                      <span className="text-gray-700">{category}</span>
                      <div className="flex gap-3 text-red-600">
                        {Array.isArray(values) && values.map((v, i) => (
                          <span key={i} className="text-xs">{v?.toFixed(0) || '0'} ₼</span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analysisData.predictions.revenue && Object.keys(analysisData.predictions.revenue).length > 0 && (
              <div className="mt-4">
                <p className="text-sm font-medium text-gray-700 mb-2">Predicted Revenue by Category:</p>
                <div className="space-y-2">
                  {Object.entries(analysisData.predictions.revenue).map(([category, values]) => (
                    <div key={category} className="flex items-center justify-between text-sm bg-green-50 p-2 rounded">
                      <span className="text-gray-700">{category}</span>
                      <div className="flex gap-3 text-green-600">
                        {Array.isArray(values) && values.map((v, i) => (
                          <span key={i} className="text-xs">{v?.toFixed(0) || '0'} ₼</span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Insights Section */}
        {analysisViewMode === "list" && analysisData.insights && analysisData.insights.length > 0 && (
          <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
            <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
                <circle cx="12" cy="12" r="10"/>
                <path d="M12 16v-4M12 8h.01"/>
              </svg>
              ML Insights
            </h4>
            <ul className="space-y-2">
              {analysisData.insights.map((insight, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                  <span className="text-purple-500 mt-0.5">•</span>
                  {insight}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Category Breakdown */}
        {analysisViewMode === "list" && analysisData.categoryBreakdown && Object.keys(analysisData.categoryBreakdown).length > 0 && (
          <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
            <h4 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9333ea" strokeWidth="2">
                <rect x="3" y="3" width="18" height="18" rx="2"/>
                <path d="M3 9h18M9 21V9"/>
              </svg>
              Category Analysis
            </h4>
            <div className="space-y-3">
              {Object.entries(analysisData.categoryBreakdown).map(([category, data]) => (
                <div key={category} className="border-b border-gray-100 pb-2 last:border-0">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-gray-800">{category}</span>
                    <span className={`text-xs px-2 py-1 rounded ${
                      data.predictedTrend === 'up' ? 'bg-red-100 text-red-700' :
                      data.predictedTrend === 'down' ? 'bg-green-100 text-green-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {data.predictedTrend === 'up' ? '↑ Increasing' :
                       data.predictedTrend === 'down' ? '↓ Decreasing' : '→ Stable'}
                    </span>
                  </div>
                  {data.currentAverage && (
                    <p className="text-xs text-gray-500 mt-1">
                      Current avg: {data.currentAverage.toFixed(2)} ₼
                    </p>
                  )}
                  {data.recommendation && (
                    <p className="text-xs text-purple-600 mt-1 italic">{data.recommendation}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCategoryBreakdown = () => {
    const { slices, total } = categoryBreakdown;

    if (slices.length === 0) {
      return <div className="text-center text-gray-500 py-8">No spending in this period</div>;
    }

    const size = 220;
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 4;

    let cursorAngle = 0;
    const arcs = slices.map((slice) => {
      const sliceAngle = (slice.percent / 100) * 360;
      const startAngle = cursorAngle;
      const endAngle = cursorAngle + sliceAngle;
      cursorAngle = endAngle;
      return { ...slice, startAngle, endAngle };
    });

    return (
      <div className="flex flex-col items-center gap-6 py-4 md:flex-row md:items-start md:justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {slices.length === 1 ? (
            <circle cx={cx} cy={cy} r={r} fill={arcs[0].color} />
          ) : (
            arcs.map((slice) => (
              <path
                key={slice.category}
                d={describeArcSlice(cx, cy, r, slice.startAngle, slice.endAngle)}
                fill={slice.color}
                stroke="#f9fafb"
                strokeWidth="2"
              />
            ))
          )}
        </svg>

        <div className="w-full max-w-xs space-y-2">
          <div className="text-sm font-semibold text-gray-900 mb-2">
            Total spending: {total.toFixed(2).replace(".", ",")} ₼
          </div>
          {slices.map((slice) => (
            <div key={slice.category} className="flex items-center justify-between text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: slice.color }} />
                <span className="text-gray-700 truncate">{slice.category}</span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-gray-500">{slice.percent.toFixed(1)}%</span>
                <span className="font-medium text-gray-900">{slice.amount.toFixed(2)} ₼</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // GitHub-contributions-style calendar heatmap of daily spending intensity.
  const renderCalendarHeatmap = () => {
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

    const maxCost = Math.max(0, ...heatmapDailyCost.map((d) => d.cost));
    const bucketColor = (cost) => {
      if (cost <= 0) return "bg-gray-100";
      if (maxCost <= 0) return "bg-gray-100";
      const ratio = cost / maxCost;
      if (ratio > 0.8) return "bg-red-600";
      if (ratio > 0.55) return "bg-red-400";
      if (ratio > 0.3) return "bg-orange-300";
      return "bg-amber-200";
    };

    // Align day 1 to its weekday column, Monday-first.
    const firstWeekday = (new Date(dailyYear, dailyMonth - 1, 1).getDay() + 6) % 7; // 0=Mon..6=Sun
    const leadingBlanks = Array.from({ length: firstWeekday });

    return (
      <div className="py-4">
        <div className="flex gap-4 mb-4 justify-center items-center">
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-700">Year:</label>
            <select
              value={dailyYear}
              onChange={(e) => setDailyYear(Number(e.target.value))}
              className="border border-gray-300 p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-sm"
            >
              {availableYears.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-gray-700">Month:</label>
            <select
              value={dailyMonth}
              onChange={(e) => setDailyMonth(Number(e.target.value))}
              className="border border-gray-300 p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-sm"
            >
              {monthNames.map((month, i) => (
                <option key={i + 1} value={i + 1}>{month}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="max-w-md mx-auto">
          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {weekdayLabels.map((label) => (
              <div key={label} className="text-center text-xs text-gray-400 font-medium">{label}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {leadingBlanks.map((_, i) => (
              <div key={`blank-${i}`} />
            ))}
            {heatmapDailyCost.map(({ day, cost }) => (
              <div
                key={day}
                className={`aspect-square rounded-md flex items-center justify-center text-xs cursor-default ${bucketColor(cost)} ${cost > maxCost * 0.55 ? "text-white" : "text-gray-600"}`}
                onMouseEnter={(e) => {
                  setHoveredDay(day - 1);
                  setMousePosition({ x: e.clientX, y: e.clientY });
                }}
                onMouseMove={(e) => setMousePosition({ x: e.clientX, y: e.clientY })}
                onMouseLeave={() => setHoveredDay(null)}
              >
                {day}
              </div>
            ))}
          </div>
        </div>

        {hoveredDay !== null && heatmapDailyCost[hoveredDay] && (
          <div
            className="fixed bg-gray-900 text-white text-xs rounded-lg px-3 py-2 pointer-events-none z-50 shadow-lg"
            style={{ left: `${mousePosition.x + 15}px`, top: `${mousePosition.y - 10}px` }}
          >
            <div className="font-semibold mb-0.5">
              {monthNames[dailyMonth - 1]} {heatmapDailyCost[hoveredDay].day}, {dailyYear}
            </div>
            <div>Spent: <span className="font-semibold">{heatmapDailyCost[hoveredDay].cost.toFixed(2)} ₼</span></div>
          </div>
        )}

        <div className="flex items-center justify-center gap-2 mt-4 text-xs text-gray-500">
          <span>Less</span>
          <span className="w-3 h-3 rounded bg-gray-100" />
          <span className="w-3 h-3 rounded bg-amber-200" />
          <span className="w-3 h-3 rounded bg-orange-300" />
          <span className="w-3 h-3 rounded bg-red-400" />
          <span className="w-3 h-3 rounded bg-red-600" />
          <span>More</span>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-gray-50 rounded-xl p-5 flex flex-col h-[70rem]">

      {/* Transaction Type Tabs (Current/Scheduled/Analysis) */}
      <div className="flex gap-2 mb-4 flex-shrink-0">
        <button
          onClick={() => {
            setTransactionTab("current");
            setViewMode("list"); // Reset to list view when switching tabs
          }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            transactionTab === "current"
              ? "bg-red-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-100"
          }`}
        >
          Current ({currentTransactions.length})
        </button>
        <button
          onClick={() => {
            setTransactionTab("scheduled");
            setViewMode("list"); // Reset to list view when switching tabs
          }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            transactionTab === "scheduled"
              ? "bg-red-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-100"
          }`}
        >
          Scheduled ({scheduledTransactions.length})
        </button>
        <button
          onClick={() => {
            setTransactionTab("analysis");
          }}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            transactionTab === "analysis"
              ? "bg-purple-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-100"
          }`}
        >
          ML Analysis
        </button>
      </div>

      {/* View Mode Tabs - Show for current and scheduled tabs only */}
      {transactionTab !== "analysis" && (
        <div className="flex gap-2 mb-4 flex-shrink-0">
          <button
            onClick={() => setViewMode("list")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              viewMode === "list"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            List
          </button>
          <button
            onClick={() => setViewMode("graph")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              viewMode === "graph"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            Graph
          </button>
          {transactionTab === "current" && (
            <button
              onClick={() => setViewMode("categories")}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                viewMode === "categories"
                  ? "bg-red-600 text-white"
                  : "bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              Categories
            </button>
          )}
          {transactionTab === "current" && (
            <button
              onClick={() => setViewMode("calendar")}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                viewMode === "calendar"
                  ? "bg-red-600 text-white"
                  : "bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              Calendar
            </button>
          )}
        </div>
      )}

      {/* Filter Buttons - Only show in list/categories view and for current transactions */}
      {(viewMode === "list" || viewMode === "categories") && transactionTab === "current" && (
        <div className="flex gap-2 mb-4 flex-shrink-0">
          <button
            onClick={() => setFilter("daily")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              filter === "daily"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            Daily
          </button>
          <button
            onClick={() => setFilter("weekly")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              filter === "weekly"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            Weekly
          </button>
          <button
            onClick={() => setFilter("monthly")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              filter === "monthly"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            Monthly
          </button>
          <button
            onClick={() => setFilter("all")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              filter === "all"
                ? "bg-red-600 text-white"
                : "bg-white text-gray-700 hover:bg-gray-100"
            }`}
          >
            All
          </button>
        </div>
      )}

      {/* Total Revenue - Only show for current transactions */}
      {transactionTab === "current" && (
        <div className={`text-gray-800 font-semibold mb-5 text-base flex-shrink-0 ${
          totalRevenue >= 0 ? "text-green-600" : "text-red-600"
        }`}>
          Total Revenue: {formattedRevenue} ₼
        </div>
      )}

      {/* Monthly Filter for Scheduled Tab */}
      {transactionTab === "scheduled" && scheduledMonths.length > 0 && (
        <div className="mb-4 flex-shrink-0">
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Filter by Month:
          </label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="border border-gray-300 p-2 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 bg-white text-sm"
          >
            <option value="all">All Months</option>
            {scheduledMonths.map(monthKey => {
              const [year, month] = monthKey.split('-');
              const date = new Date(year, parseInt(month) - 1);
              const monthLabel = date.toLocaleString('default', { month: 'short' }) + ' ' + year;
              return (
                <option key={monthKey} value={monthKey}>{monthLabel}</option>
              );
            })}
          </select>
        </div>
      )}

      {/* Scheduled Transactions Info and Expected Revenue */}
      {transactionTab === "scheduled" && (
        <div className="mb-5 flex-shrink-0 space-y-3">
          {/* Info Box */}
          <div className="text-gray-600 text-sm bg-blue-50 p-3 rounded-lg border border-blue-200">
            <div className="font-medium text-blue-900 mb-1">Scheduled Transactions</div>
            <div className="text-blue-700 text-xs">
              These transactions will be processed automatically when their scheduled date arrives. They do not affect your current balance or limits. Uncheck transactions to exclude them from expected revenue calculations.
            </div>
          </div>
          
          {/* Expected Revenue Summary */}
          {scheduledTransactions.length > 0 && (
            <div className="bg-white p-4 rounded-lg border border-gray-200 shadow-sm">
              <div className="font-semibold text-gray-900 mb-3 text-base">Expected Revenue</div>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600">Expected Revenue:</span>
                  <span className="font-semibold text-green-600 text-base">
                    +{expectedRevenue.revenue.toFixed(2).replace(".", ",")} ₼
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600">Expected Spending:</span>
                  <span className="font-semibold text-red-600 text-base">
                    -{expectedRevenue.cost.toFixed(2).replace(".", ",")} ₼
                  </span>
                </div>
                <div className="border-t border-gray-200 pt-2 mt-2">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium text-gray-700">Net Expected Revenue:</span>
                    <span className={`font-bold text-base ${
                      expectedRevenue.net >= 0 ? "text-green-600" : "text-red-600"
                    }`}>
                      {expectedRevenue.net >= 0 ? "+" : ""}
                      {expectedRevenue.net.toFixed(2).replace(".", ",")} ₼
                    </span>
                  </div>
                </div>
                {currentCard && projectedBalance !== null && (
                  <div className="border-t border-gray-200 pt-2 mt-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-600">Current Balance:</span>
                      <span className="font-medium text-gray-700 text-base">
                        {Number(currentCard.amount || 0).toFixed(2).replace(".", ",")} ₼
                      </span>
                    </div>
                    <div className="flex justify-between items-center mt-2">
                      <span className="text-sm font-semibold text-gray-900">Projected Balance:</span>
                      <span className={`font-bold text-lg ${
                        projectedBalance >= 0 ? "text-green-600" : "text-red-600"
                      }`}>
                        {projectedBalance.toFixed(2).replace(".", ",")} ₼
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="overflow-y-auto flex-1 min-h-0">
        {transactionTab === "analysis" ? (
          <>
            {renderAnomalies()}
            {renderAnalysis()}
          </>
        ) : viewMode === "graph" ? (
          renderGraph()
        ) : viewMode === "categories" ? (
          renderCategoryBreakdown()
        ) : viewMode === "calendar" ? (
          renderCalendarHeatmap()
        ) : (
          filteredTransactions.length === 0 ? (
            <div className="text-center text-gray-500 py-8">No transactions found</div>
          ) : (
            filteredTransactions.map(tx => {
              const time = formatTime(tx.date);
              const category = tx.category || "Other";
              const formattedAmount = Number(tx.amount).toFixed(2).replace(".", ",");
              
              return (
                <div
                  key={tx.id}
                  className="flex items-center gap-4 py-4 border-b border-gray-200 last:border-0 hover:bg-gray-100 transition-colors group"
                >
                  {/* Checkbox for scheduled transactions */}
                  {transactionTab === "scheduled" && onToggleIncludeInExpected && (
                    <input
                      type="checkbox"
                      checked={tx.includeInExpected !== false}
                      onChange={() => onToggleIncludeInExpected(tx.id, tx.includeInExpected !== false ? false : true)}
                      className="w-5 h-5 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer"
                      title={tx.includeInExpected !== false ? "Included in expected revenue" : "Excluded from expected revenue"}
                    />
                  )}

                  {/* Icon */}
                  {getTransactionIcon(category, tx.type)}

                  {/* Transaction Details */}
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-gray-900 text-base truncate flex items-center gap-2">
                      {tx.title}
                      {tx.recurring && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-600 text-[10px] font-medium flex-shrink-0"
                          title={`Repeats ${tx.recurrenceInterval}`}
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M17 1l4 4-4 4M3 11V9a4 4 0 014-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 01-4 4H3"/>
                          </svg>
                          {tx.recurrenceInterval ? tx.recurrenceInterval.charAt(0).toUpperCase() + tx.recurrenceInterval.slice(1) : "Recurring"}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {transactionTab === "scheduled" ? (
                        <>
                          Scheduled: {new Date(tx.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at {time} · {category}
                          {tx.includeInExpected === false && (
                            <span className="ml-2 text-orange-600 font-medium">(Excluded from expected revenue)</span>
                          )}
                        </>
                      ) : (
                        <>
                          {formatDateWithTime(tx.date)} · {category}
                        </>
                      )}
                    </div>
                  </div>

                  {/* Amount */}
                  <div
                    className={`font-semibold text-base whitespace-nowrap ${
                      tx.type === "cost" ? "text-red-600" : "text-green-600"
                    }`}
                  >
                    {tx.type === "cost" ? "-" : "+"}
                    {formattedAmount} ₼
                  </div>

                  {/* Delete Button */}
                  {onDeleteTransaction && (
                    <button
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to delete transaction "${tx.title}"?`)) {
                          onDeleteTransaction(tx.id);
                        }
                      }}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors opacity-0 group-hover:opacity-100 cursor-pointer"
                      title="Delete Transaction"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                      </svg>
                    </button>
                  )}
                </div>
              );
            })
          )
        )}
      </div>

    </div>
  );
}

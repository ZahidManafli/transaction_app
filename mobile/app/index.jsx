import { useEffect, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";

import CardSelector from "../src/components/CardSelector";
import CardDisplay from "../src/components/CardDisplay";
import ActionButtons from "../src/components/ActionButtons";
import TransactionList from "../src/components/TransactionList";
import AddCardModal from "../src/components/AddCardModal";
import AddTransactionModal from "../src/components/AddTransactionModal";
import CardLimitModal from "../src/components/CardLimitModal";
import CardCategoryLimitModal from "../src/components/CardCategoryLimitModal";
import CardPlanModal from "../src/components/CardPlanModal";
import CardWishModal from "../src/components/CardWishModal";
import AuthPanel from "../src/components/AuthPanel";
import Icon from "../src/components/ui/Icon";
import Button, { IconButton } from "../src/components/ui/Button";
import Sheet from "../src/components/ui/Sheet";

import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, db } from "../src/firebase/client";
import { addCardToTable } from "../src/firebase/cards";
import { addTransactionToTable } from "../src/firebase/transactions";
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  updateDoc,
  doc,
  deleteDoc,
} from "firebase/firestore";
import {
  exportToExcel,
  pickAndParseExcelFile,
  validateImportData,
  downloadTemplate,
} from "../src/services/excelService";
import { confirmAsync } from "../src/utils/confirm";
import { colors, spacing, radius, fontSize, type, shadow, ripple } from "../src/styles/theme";

function BottomTabButton({ icon, iconOutline, label, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      android_ripple={ripple()}
      style={styles.tabBarItem}
      hitSlop={6}
    >
      <Icon name={active ? icon : iconOutline} size={22} color={active ? colors.primary600 : colors.gray400} />
      <Text style={[styles.tabBarLabel, active && styles.tabBarLabelActive]}>{label}</Text>
    </Pressable>
  );
}

export default function Home() {
  const [cards, setCards] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [selectedCardId, setSelectedCardId] = useState(null);

  const [showAddCard, setShowAddCard] = useState(false);
  const [showAddTx, setShowAddTx] = useState(false);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [showCategoryLimitModal, setShowCategoryLimitModal] = useState(false);
  const [showPlanModal, setShowPlanModal] = useState(false);
  const [showWishModal, setShowWishModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importData, setImportData] = useState(null);
  const [importValidation, setImportValidation] = useState(null);
  const [importLoading, setImportLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("home"); // "home" | "others"

  // Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthLoading(false);
      if (user) {
        await AsyncStorage.setItem("userId", user.uid);
      } else {
        await AsyncStorage.removeItem("userId");
        setCards([]);
        setTransactions([]);
        setSelectedCardId(null);
      }
    });
    return () => unsub();
  }, []);

  // Load cards for the signed-in user from Firestore
  useEffect(() => {
    const loadCards = async () => {
      const userId = await AsyncStorage.getItem("userId");
      if (!userId) {
        setCards([]);
        setSelectedCardId(null);
        return;
      }
      try {
        const cardsRef = collection(db, "cards");
        const q = query(cardsRef, where("user_id", "==", userId));
        const snapshot = await getDocs(q);
        const fetched = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            cardNumber: data.card_number,
            amount: data.current_amount ?? 0,
            limits: data.limits || [],
            categoryLimits: data.categoryLimits || [],
            plans: data.plans || [],
            wishes: data.wishes || [],
          };
        });
        setCards(fetched);
        if (fetched.length) {
          setSelectedCardId((prev) => (prev && fetched.some((c) => c.id === prev) ? prev : fetched[0].id));
        } else {
          setSelectedCardId(null);
        }
      } catch (err) {
        console.error("Failed to load cards", err);
      }
    };
    loadCards();
  }, [currentUser]);

  // Compute the next occurrence date for a recurring transaction series.
  const addRecurrenceInterval = (date, interval) => {
    const d = new Date(date);
    if (interval === "daily") d.setDate(d.getDate() + 1);
    else if (interval === "weekly") d.setDate(d.getDate() + 7);
    else if (interval === "monthly") d.setMonth(d.getMonth() + 1);
    else if (interval === "yearly") d.setFullYear(d.getFullYear() + 1);
    return d;
  };

  // Given a transaction that just became active (or was just created), create
  // its next scheduled occurrence if it belongs to a recurring series and the
  // series hasn't ended yet. The new occurrence is always future-dated
  // (scheduled: true, isAffect: false) and never touches the card balance —
  // it only gets applied once it's processed by processScheduledTransactions.
  const scheduleNextRecurrence = async (tx) => {
    if (!tx.recurring) return;
    const nextDate = addRecurrenceInterval(tx.date, tx.recurrenceInterval);
    if (tx.recurrenceEndDate && nextDate > new Date(tx.recurrenceEndDate)) return;

    try {
      const nextTxFields = {
        cardId: tx.cardId,
        title: tx.title,
        type: tx.type,
        category: tx.category,
        amount: tx.amount,
        date: nextDate.toISOString(),
        scheduled: true,
        isAffect: false,
        includeInExpected: true,
        recurring: true,
        recurrenceInterval: tx.recurrenceInterval,
        recurrenceEndDate: tx.recurrenceEndDate || null,
        recurrenceId: tx.recurrenceId,
      };
      const result = await addTransactionToTable(nextTxFields);
      if (result.error) throw result.error;

      if (tx.cardId === selectedCardId) {
        const newTx = { id: result.id, ...nextTxFields };
        setTransactions((prev) => [newTx, ...prev].sort((a, b) => new Date(b.date) - new Date(a.date)));
      }
    } catch (err) {
      console.error("Failed to schedule next recurrence", err);
    }
  };

  // Process scheduled transactions that have passed their scheduled time
  const processScheduledTransactions = async () => {
    const userId = await AsyncStorage.getItem("userId");
    if (!userId || !cards.length) return;

    try {
      const txRef = collection(db, "transactions");
      const allTransactionsSnapshot = await getDocs(txRef);
      const allTransactions = allTransactionsSnapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      for (const card of cards) {
        const cardTransactions = allTransactions.filter((tx) => tx.cardId === card.id);

        const now = new Date();
        const transactionsToProcess = cardTransactions.filter((tx) => {
          const txDate = new Date(tx.date);
          const isPast = txDate <= now;
          return tx.scheduled === true && tx.isAffect === false && isPast;
        });

        if (transactionsToProcess.length === 0) continue;

        for (const tx of transactionsToProcess) {
          await updateDoc(doc(db, "transactions", tx.id), { isAffect: true });

          const cardToUpdate = cards.find((c) => c.id === tx.cardId);
          if (cardToUpdate) {
            const updatedAmount =
              tx.type === "cost" ? cardToUpdate.amount - tx.amount : cardToUpdate.amount + tx.amount;

            await updateDoc(doc(db, "cards", cardToUpdate.id), { current_amount: updatedAmount });

            setCards((prev) => prev.map((c) => (c.id === cardToUpdate.id ? { ...c, amount: updatedAmount } : c)));
          }

          // This tx only ever matches the filter above once (isAffect flips to
          // true right after), so this can't double-schedule the next occurrence.
          if (tx.recurring) {
            await scheduleNextRecurrence(tx);
          }
        }

        if (card.id === selectedCardId) {
          setTransactions((prev) =>
            prev.map((t) => {
              const txToUpdate = transactionsToProcess.find((ptx) => ptx.id === t.id);
              return txToUpdate ? { ...t, isAffect: true } : t;
            })
          );
        }
      }
    } catch (err) {
      console.error("Failed to process scheduled transactions", err);
    }
  };

  // Load transactions for the selected card from Firestore
  useEffect(() => {
    const loadTransactions = async () => {
      if (!selectedCardId) {
        setTransactions([]);
        return;
      }
      try {
        const txRef = collection(db, "transactions");
        const q = query(txRef, where("cardId", "==", selectedCardId), orderBy("date", "desc"));
        const snapshot = await getDocs(q);
        const fetched = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ...data,
            includeInExpected: data.includeInExpected !== undefined ? data.includeInExpected : true,
          };
        });
        setTransactions(fetched);
        await processScheduledTransactions();
      } catch (err) {
        console.error("Failed to load transactions", err);
      }
    };
    loadTransactions();
  }, [selectedCardId]);

  // Periodic check for scheduled transactions (every 60 seconds)
  useEffect(() => {
    if (cards.length === 0) return;
    const interval = setInterval(() => {
      processScheduledTransactions();
    }, 60000);
    return () => clearInterval(interval);
  }, [cards.length]);

  const addCard = async (card) => {
    try {
      const userId = await AsyncStorage.getItem("userId");
      if (!userId) {
        Alert.alert("Sign in required", "Please sign in to add a card.");
        return;
      }

      const fsCard = {
        card_number: card.cardNumber,
        current_amount: Number(card.amount),
        user_id: userId,
      };
      const fsResult = await addCardToTable(fsCard);
      if (fsResult.error) throw fsResult.error;

      const newCard = {
        id: fsResult.id,
        cardNumber: card.cardNumber,
        amount: Number(card.amount),
        limits: card.limits || [],
        categoryLimits: card.categoryLimits || [],
        plans: card.plans || [],
        wishes: card.wishes || [],
      };
      setCards((prev) => [...prev, newCard]);
      setSelectedCardId(newCard.id);
    } catch (err) {
      console.error("Add card failed", err);
      Alert.alert("Error", "Failed to add card. Please try again.");
    }
  };

  const addTransaction = async (tx) => {
    const txDate = new Date(tx.date);
    const now = new Date();
    const isFutureTransaction = txDate > now;

    const scheduled = isFutureTransaction;
    const isAffect = !isFutureTransaction;

    if (tx.type === "cost" && !isFutureTransaction) {
      const card = cards.find((c) => c.id === tx.cardId);
      if (card && card.limits && card.limits.length > 0) {
        const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
        const limit = card.limits.find((l) => l.month === monthKey);

        if (limit) {
          const currentMonthSpending = transactions
            .filter((t) => {
              if (t.cardId !== tx.cardId || t.type !== "cost") return false;
              if (!t.isAffect) return false;
              const tDate = new Date(t.date);
              const tMonthKey = `${tDate.getFullYear()}-${String(tDate.getMonth() + 1).padStart(2, "0")}`;
              return tMonthKey === monthKey;
            })
            .reduce((sum, t) => sum + t.amount, 0);

          const newTotalSpending = currentMonthSpending + tx.amount;

          if (newTotalSpending > limit.amount) {
            const confirmMessage = `Warning: This transaction will exceed the monthly limit of ${limit.amount} ₼ for ${new Date(
              txDate.getFullYear(),
              txDate.getMonth()
            ).toLocaleString("default", { month: "short", year: "numeric" })}.\n\nCurrent spending: ${currentMonthSpending.toFixed(
              2
            )} ₼\nAfter this transaction: ${newTotalSpending.toFixed(2)} ₼\nLimit: ${limit.amount} ₼\n\nDo you want to proceed?`;

            const proceed = await confirmAsync(confirmMessage, "Monthly limit warning");
            if (!proceed) return;
          }
        }
      }

      if (card && card.categoryLimits && card.categoryLimits.length > 0) {
        const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
        const categoryLimit = card.categoryLimits.find((l) => l.month === monthKey && l.category === tx.category);

        if (categoryLimit) {
          const currentCategorySpending = transactions
            .filter((t) => {
              if (t.cardId !== tx.cardId || t.type !== "cost" || t.category !== tx.category) return false;
              if (!t.isAffect) return false;
              const tDate = new Date(t.date);
              const tMonthKey = `${tDate.getFullYear()}-${String(tDate.getMonth() + 1).padStart(2, "0")}`;
              return tMonthKey === monthKey;
            })
            .reduce((sum, t) => sum + t.amount, 0);

          const newCategorySpending = currentCategorySpending + tx.amount;

          if (newCategorySpending > categoryLimit.amount) {
            const confirmMessage = `Warning: This transaction will exceed the "${tx.category}" category limit of ${categoryLimit.amount} ₼ for ${new Date(
              txDate.getFullYear(),
              txDate.getMonth()
            ).toLocaleString("default", { month: "short", year: "numeric" })}.\n\nCurrent spending: ${currentCategorySpending.toFixed(
              2
            )} ₼\nAfter this transaction: ${newCategorySpending.toFixed(2)} ₼\nLimit: ${categoryLimit.amount} ₼\n\nDo you want to proceed?`;

            const proceed = await confirmAsync(confirmMessage, "Category limit warning");
            if (!proceed) return;
          }
        }
      }
    }

    if (!isFutureTransaction) {
      const card = cards.find((c) => c.id === tx.cardId);
      if (card && card.plans && card.plans.length > 0) {
        const monthKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
        const plan = card.plans.find((p) => p.month === monthKey);

        if (plan) {
          const currentBalance = card.amount || 0;
          const newBalance = tx.type === "cost" ? currentBalance - tx.amount : currentBalance + tx.amount;

          if (newBalance < plan.amount) {
            const confirmMessage = `Warning: This transaction will cause your balance to go below the monthly plan minimum of ${plan.amount} ₼ for ${new Date(
              txDate.getFullYear(),
              txDate.getMonth()
            ).toLocaleString("default", { month: "short", year: "numeric" })}.\n\nCurrent balance: ${currentBalance.toFixed(
              2
            )} ₼\nAfter this transaction: ${newBalance.toFixed(2)} ₼\nPlan minimum: ${plan.amount} ₼\n\nDo you want to proceed?`;

            const proceed = await confirmAsync(confirmMessage, "Plan minimum warning");
            if (!proceed) return;
          }
        }
      }
    }

    try {
      const txWithFlags = { ...tx, scheduled, isAffect };

      const fsResult = await addTransactionToTable(txWithFlags);
      if (fsResult.error) throw fsResult.error;
      const newTx = { id: fsResult.id, ...txWithFlags };

      if (tx.cardId === selectedCardId) {
        setTransactions((prev) => [newTx, ...prev].sort((a, b) => new Date(b.date) - new Date(a.date)));
      }

      if (isAffect) {
        const card = cards.find((c) => c.id === newTx.cardId);
        if (card) {
          const updatedAmount = newTx.type === "cost" ? card.amount - newTx.amount : card.amount + newTx.amount;
          await updateDoc(doc(db, "cards", card.id), { current_amount: updatedAmount });
          setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, amount: updatedAmount } : c)));
        }
      }

      if (newTx.recurring) {
        await scheduleNextRecurrence(newTx);
      }
    } catch (err) {
      console.error("Add transaction failed", err);
      Alert.alert("Error", "Failed to add transaction. Please try again.");
    }
  };

  const deleteTransaction = async (txId) => {
    const transaction = transactions.find((t) => t.id === txId);
    if (!transaction) return;

    try {
      await deleteDoc(doc(db, "transactions", txId));
      setTransactions((prev) => prev.filter((t) => t.id !== txId));

      if (transaction.isAffect) {
        const card = cards.find((c) => c.id === transaction.cardId);
        if (card) {
          const updatedAmount =
            transaction.type === "cost" ? card.amount + transaction.amount : card.amount - transaction.amount;
          await updateDoc(doc(db, "cards", card.id), { current_amount: updatedAmount });
          setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, amount: updatedAmount } : c)));
        }
      }
    } catch (err) {
      console.error("Delete transaction failed", err);
      Alert.alert("Error", "Failed to delete transaction. Please try again.");
    }
  };

  const deleteCard = async (cardId) => {
    try {
      const txRef = collection(db, "transactions");
      const q = query(txRef, where("cardId", "==", cardId));
      const snapshot = await getDocs(q);
      const deleteTxPromises = snapshot.docs.map((d) => deleteDoc(doc(db, "transactions", d.id)));
      await Promise.all(deleteTxPromises);

      await deleteDoc(doc(db, "cards", cardId));

      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setTransactions((prev) => prev.filter((t) => t.cardId !== cardId));

      const remainingCards = cards.filter((c) => c.id !== cardId);
      setSelectedCardId(remainingCards.length > 0 ? remainingCards[0].id : null);
    } catch (err) {
      console.error("Delete card failed", err);
      Alert.alert("Error", "Failed to delete card. Please try again.");
    }
  };

  const handleExport = async () => {
    try {
      const txRef = collection(db, "transactions");
      let allTransactions = [];
      for (const card of cards) {
        const q = query(txRef, where("cardId", "==", card.id));
        const snapshot = await getDocs(q);
        allTransactions = [...allTransactions, ...snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))];
      }
      await exportToExcel(cards, allTransactions);
    } catch (err) {
      console.error("Export failed", err);
      Alert.alert("Error", "Failed to export data. Please try again.");
    }
  };

  const handlePickImportFile = async () => {
    try {
      setImportLoading(true);
      const data = await pickAndParseExcelFile();
      if (!data) return; // user cancelled
      setImportData(data);
      setImportValidation(validateImportData(data, cards));
    } catch (err) {
      Alert.alert("Import error", `Failed to parse file: ${err.message}`);
    } finally {
      setImportLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importData || !importValidation?.isValid) return;

    try {
      setImportLoading(true);
      const userId = await AsyncStorage.getItem("userId");
      if (!userId) {
        Alert.alert("Sign in required", "Please sign in to import data.");
        return;
      }

      const cardNumberToCard = {};
      cards.forEach((c) => {
        cardNumberToCard[c.cardNumber] = c;
      });

      for (const cardData of importData.cards) {
        if (cardNumberToCard[cardData.card_number]) continue;

        const fsCard = {
          card_number: cardData.card_number,
          current_amount: cardData.current_amount,
          user_id: userId,
        };
        const result = await addCardToTable(fsCard);
        if (!result.error) {
          const newCard = {
            id: result.id,
            cardNumber: cardData.card_number,
            amount: cardData.current_amount,
            limits: [],
            categoryLimits: [],
            plans: [],
            wishes: [],
          };
          cardNumberToCard[cardData.card_number] = newCard;
          setCards((prev) => [...prev, newCard]);
        }
      }

      for (const txData of importData.transactions) {
        const card = cardNumberToCard[txData.card_number];
        if (!card) continue;

        const txDate = new Date(txData.date);
        const now = new Date();
        const isFuture = txDate > now;

        const tx = {
          cardId: card.id,
          title: txData.title,
          type: txData.type,
          category: txData.category,
          amount: txData.amount,
          date: txData.date,
          scheduled: txData.scheduled || isFuture,
          isAffect: txData.isAffect || !isFuture,
          includeInExpected: txData.includeInExpected,
        };

        const result = await addTransactionToTable(tx);
        if (!result.error && tx.isAffect) {
          const updatedAmount = tx.type === "cost" ? card.amount - tx.amount : card.amount + tx.amount;
          await updateDoc(doc(db, "cards", card.id), { current_amount: updatedAmount });
          card.amount = updatedAmount;
          setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, amount: updatedAmount } : c)));
        }
      }

      for (const type of ["limits", "plans", "wishes"]) {
        for (const item of importData[type]) {
          const card = cardNumberToCard[item.card_number];
          if (!card) continue;

          const currentArray = card[type] || [];
          if (!currentArray.some((existing) => existing.month === item.month)) {
            const newEntry =
              type === "wishes"
                ? { month: item.month, targetAmount: item.amount }
                : { month: item.month, amount: item.amount };
            const newArray = [...currentArray, newEntry];
            await updateDoc(doc(db, "cards", card.id), { [type]: newArray });
            card[type] = newArray;
            setCards((prev) => prev.map((c) => (c.id === card.id ? { ...c, [type]: newArray } : c)));
          }
        }
      }

      Alert.alert("Success", "Import completed successfully!");
      setShowImportModal(false);
      setImportData(null);
      setImportValidation(null);

      if (selectedCardId) {
        const txRef = collection(db, "transactions");
        const q = query(txRef, where("cardId", "==", selectedCardId), orderBy("date", "desc"));
        const snapshot = await getDocs(q);
        setTransactions(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    } catch (err) {
      console.error("Import failed", err);
      Alert.alert("Import failed", err.message);
    } finally {
      setImportLoading(false);
    }
  };

  const selectedCard = cards.find((c) => c.id === selectedCardId);

  if (authLoading) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <ActivityIndicator size="large" color={colors.primary600} />
      </SafeAreaView>
    );
  }

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.authScreen}>
        <ScrollView contentContainerStyle={styles.authScrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.brandMark}>
            <Icon name="wallet-outline" size={30} color={colors.white} />
          </View>
          <Text style={styles.authTitle}>BirCib</Text>
          <Text style={styles.authSubtitle}>
            Sign in or create an account to manage your cards, transactions and savings plans.
          </Text>
          <AuthPanel />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right", "bottom"]}>
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <View style={styles.headerBrandMark}>
            <Icon name="wallet-outline" size={18} color={colors.white} />
          </View>
          <Text style={styles.headerTitle}>BirCib</Text>
        </View>
        <View style={styles.headerActions}>
          <IconButton
            name="download-outline"
            onPress={handleExport}
            disabled={cards.length === 0}
            color={colors.green700}
            background={colors.green50}
          />
          <IconButton
            name="cloud-upload-outline"
            onPress={() => setShowImportModal(true)}
            color={colors.blue700}
            background={colors.blue50}
          />
          <IconButton
            name="log-out-outline"
            onPress={() => signOut(auth)}
            color={colors.gray700}
            background={colors.gray100}
          />
        </View>
      </View>

      <View style={styles.tabContent}>
        {activeTab === "home" ? (
          <ScrollView contentContainerStyle={styles.homeContent} keyboardShouldPersistTaps="handled">
            <CardSelector cards={cards} selected={selectedCardId} onSelect={setSelectedCardId} onDelete={deleteCard} />

            {selectedCard && (
              <CardDisplay
                card={selectedCard}
                transactions={transactions.filter((t) => t.cardId === selectedCardId)}
                onManageLimits={() => setShowLimitModal(true)}
                onManageCategoryLimits={() => setShowCategoryLimitModal(true)}
                onManagePlans={() => setShowPlanModal(true)}
                onManageWishes={() => setShowWishModal(true)}
              />
            )}

            <ActionButtons onAddCard={() => setShowAddCard(true)} onAddTransaction={() => setShowAddTx(true)} />
          </ScrollView>
        ) : (
          // TransactionList owns its own internal FlatList/ScrollView — give it a
          // bounded flex:1 region instead of nesting it inside another ScrollView.
          <View style={styles.transactionListWrap}>
            <TransactionList
              transactions={transactions.filter((t) => t.cardId === selectedCardId)}
              onDeleteTransaction={deleteTransaction}
              currentCard={selectedCard}
              onToggleIncludeInExpected={async (txId, newValue) => {
                try {
                  await updateDoc(doc(db, "transactions", txId), { includeInExpected: newValue });
                  setTransactions((prev) =>
                    prev.map((t) => (t.id === txId ? { ...t, includeInExpected: newValue } : t))
                  );
                } catch (err) {
                  console.error("Failed to update transaction", err);
                  Alert.alert("Error", "Failed to update transaction. Please try again.");
                }
              }}
            />
          </View>
        )}
      </View>

      <View style={styles.bottomTabBar}>
        <BottomTabButton
          icon="home"
          iconOutline="home-outline"
          label="Home"
          active={activeTab === "home"}
          onPress={() => setActiveTab("home")}
        />
        <BottomTabButton
          icon="swap-horizontal"
          iconOutline="swap-horizontal-outline"
          label="Others"
          active={activeTab === "others"}
          onPress={() => setActiveTab("others")}
        />
      </View>

      {showAddCard && <AddCardModal onClose={() => setShowAddCard(false)} onSubmit={addCard} />}

      {showAddTx && (
        <AddTransactionModal
          onClose={() => setShowAddTx(false)}
          onSubmit={addTransaction}
          cards={cards}
          defaultCardId={selectedCardId}
        />
      )}

      {showLimitModal && selectedCard && (
        <CardLimitModal
          card={selectedCard}
          onClose={() => setShowLimitModal(false)}
          onUpdate={(updatedCard) => setCards((prev) => prev.map((c) => (c.id === updatedCard.id ? updatedCard : c)))}
        />
      )}

      {showCategoryLimitModal && selectedCard && (
        <CardCategoryLimitModal
          card={selectedCard}
          onClose={() => setShowCategoryLimitModal(false)}
          onUpdate={(updatedCard) => setCards((prev) => prev.map((c) => (c.id === updatedCard.id ? updatedCard : c)))}
        />
      )}

      {showPlanModal && selectedCard && (
        <CardPlanModal
          card={selectedCard}
          onClose={() => setShowPlanModal(false)}
          onUpdate={(updatedCard) => setCards((prev) => prev.map((c) => (c.id === updatedCard.id ? updatedCard : c)))}
        />
      )}

      {showWishModal && selectedCard && (
        <CardWishModal
          card={selectedCard}
          onClose={() => setShowWishModal(false)}
          onUpdate={(updatedCard) => setCards((prev) => prev.map((c) => (c.id === updatedCard.id ? updatedCard : c)))}
        />
      )}

      <Sheet
        visible={showImportModal}
        onClose={() => {
          setShowImportModal(false);
          setImportData(null);
          setImportValidation(null);
        }}
        title="Import from Excel"
        maxHeightPct="90%"
        footer={
          <>
            <View style={{ flex: 1 }}>
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => {
                  setShowImportModal(false);
                  setImportData(null);
                  setImportValidation(null);
                }}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                label={importLoading ? "Importing..." : "Import Data"}
                variant="primary"
                icon="checkmark-circle-outline"
                loading={importLoading}
                disabled={!importData || !importValidation?.isValid || importLoading}
                onPress={handleConfirmImport}
              />
            </View>
          </>
        }
      >
        <ScrollView style={styles.importBody} contentContainerStyle={{ padding: spacing.lg }}>
          {!importData ? (
            <View style={{ gap: spacing.md }}>
              <Text style={styles.importHint}>
                Pick an Excel file (.xlsx) containing your financial data. The file should have sheets
                named: Cards, Transactions, Limits, Plans, Wishes.
              </Text>

              <Pressable
                style={({ pressed }) => [styles.pickFileBox, pressed && styles.pickFileBoxPressed]}
                onPress={handlePickImportFile}
                disabled={importLoading}
              >
                <Icon name="document-outline" size={28} color={colors.primary500} />
                <Text style={styles.pickFileText}>
                  {importLoading ? "Processing file..." : "Tap to select file"}
                </Text>
              </Pressable>

              <Button
                label="Share Template"
                icon="share-outline"
                variant="outline"
                onPress={() => downloadTemplate()}
              />
            </View>
          ) : (
            <View style={{ gap: spacing.md }}>
              <View
                style={[
                  styles.validationBox,
                  importValidation?.isValid ? styles.validationOk : styles.validationError,
                ]}
              >
                <View style={styles.validationTitleRow}>
                  <Icon
                    name={importValidation?.isValid ? "checkmark-circle" : "alert-circle"}
                    size={18}
                    color={importValidation?.isValid ? colors.green700 : colors.red700}
                  />
                  <Text
                    style={[
                      styles.validationTitle,
                      { color: importValidation?.isValid ? colors.green800 : colors.red800 },
                    ]}
                  >
                    {importValidation?.isValid ? "Data is valid" : "Validation errors found"}
                  </Text>
                </View>

                {importValidation?.errors?.length > 0 && (
                  <View style={{ marginTop: spacing.sm }}>
                    <Text style={styles.validationLabel}>Errors:</Text>
                    {importValidation.errors.slice(0, 5).map((err, i) => (
                      <Text key={i} style={styles.validationErrorText}>
                        {"•"} {err}
                      </Text>
                    ))}
                    {importValidation.errors.length > 5 && (
                      <Text style={styles.validationErrorText}>
                        ...and {importValidation.errors.length - 5} more
                      </Text>
                    )}
                  </View>
                )}

                {importValidation?.warnings?.length > 0 && (
                  <View style={{ marginTop: spacing.sm }}>
                    <Text style={styles.validationLabel}>Warnings:</Text>
                    {importValidation.warnings.slice(0, 3).map((warn, i) => (
                      <Text key={i} style={styles.validationWarnText}>
                        {"•"} {warn}
                      </Text>
                    ))}
                  </View>
                )}
              </View>

              <View style={styles.summaryGrid}>
                {[
                  ["Cards", importValidation?.summary?.cards, colors.blue600],
                  ["Transactions", importValidation?.summary?.transactions, colors.purple600],
                  ["Limits", importValidation?.summary?.limits, colors.red600],
                  ["Plans", importValidation?.summary?.plans, colors.green600],
                  ["Wishes", importValidation?.summary?.wishes, colors.yellow600],
                ].map(([label, count, color]) => (
                  <View key={label} style={styles.summaryCell}>
                    <Text style={[styles.summaryCount, { color }]}>{count || 0}</Text>
                    <Text style={styles.summaryLabel}>{label}</Text>
                  </View>
                ))}
              </View>

              <Pressable
                style={styles.selectDifferentFileRow}
                onPress={() => {
                  setImportData(null);
                  setImportValidation(null);
                }}
              >
                <Icon name="arrow-back" size={16} color={colors.blue600} />
                <Text style={styles.selectDifferentFile}>Select different file</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centerScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  authScreen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  authScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: spacing.xl,
  },
  brandMark: {
    alignSelf: "center",
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.primary600,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
    ...shadow.sm,
  },
  authTitle: {
    ...type.display,
    textAlign: "center",
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  authSubtitle: {
    ...type.body,
    textAlign: "center",
    color: colors.textSecondary,
    paddingHorizontal: spacing.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerBrand: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  headerBrandMark: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.primary600,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    ...type.title,
    color: colors.textPrimary,
  },
  headerActions: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  tabContent: {
    flex: 1,
  },
  homeContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  transactionListWrap: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  bottomTabBar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
  },
  tabBarItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: spacing.xs,
  },
  tabBarLabel: {
    ...type.caption,
    color: colors.gray400,
  },
  tabBarLabelActive: {
    color: colors.primary600,
    fontWeight: "700",
  },
  importBody: {
    maxHeight: 460,
  },
  importHint: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  pickFileBox: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primary200,
    borderRadius: radius.lg,
    paddingVertical: spacing["2xl"],
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primary50,
  },
  pickFileBoxPressed: {
    backgroundColor: colors.primary100,
  },
  pickFileText: {
    fontSize: fontSize.sm,
    fontWeight: "600",
    color: colors.primary700,
  },
  validationBox: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
  },
  validationOk: { backgroundColor: colors.green50, borderColor: colors.green200 },
  validationError: { backgroundColor: colors.red50, borderColor: colors.red200 },
  validationTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  validationTitle: { fontWeight: "700", fontSize: fontSize.base },
  validationLabel: { fontSize: fontSize.sm, fontWeight: "500", color: colors.red700, marginBottom: 2 },
  validationErrorText: { fontSize: fontSize.xs, color: colors.red600 },
  validationWarnText: { fontSize: fontSize.xs, color: colors.yellow700 },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    backgroundColor: colors.gray50,
    borderRadius: radius.lg,
    padding: spacing.sm,
  },
  summaryCell: {
    flexBasis: "18%",
    flexGrow: 1,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.xs,
    alignItems: "center",
  },
  summaryCount: { fontWeight: "700", fontSize: fontSize.md },
  summaryLabel: { fontSize: fontSize.xs, color: colors.gray500 },
  selectDifferentFileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    alignSelf: "flex-start",
  },
  selectDifferentFile: {
    fontSize: fontSize.sm,
    fontWeight: "600",
    color: colors.blue600,
  },
});

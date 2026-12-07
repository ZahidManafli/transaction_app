import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./client";

// Adds a transaction to Firestore "transactions" collection
// Expected fields: cardId, title, type, category, amount, date (ISO string), scheduled (boolean), isAffect (boolean), includeInExpected (boolean)
// Recurring fields (all optional, only set when tx.recurring is true):
//   recurring (boolean), recurrenceInterval ("daily"|"weekly"|"monthly"|"yearly"),
//   recurrenceEndDate (ISO string | null), recurrenceId (string shared across one series' instances)
export const addTransactionToTable = async (tx) => {
  try {
    const docRef = await addDoc(collection(db, "transactions"), {
      cardId: tx.cardId,
      title: tx.title,
      type: tx.type,
      category: tx.category,
      amount: Number(tx.amount),
      date: tx.date,
      scheduled: tx.scheduled ?? false,
      isAffect: tx.isAffect ?? false,
      includeInExpected: tx.includeInExpected ?? true,
      recurring: tx.recurring ?? false,
      recurrenceInterval: tx.recurring ? tx.recurrenceInterval : null,
      recurrenceEndDate: tx.recurring ? (tx.recurrenceEndDate ?? null) : null,
      recurrenceId: tx.recurring ? tx.recurrenceId : null,
      createdAt: serverTimestamp(),
    });
    return { id: docRef.id };
  } catch (error) {
    console.error("Error adding transaction:", error);
    return { error };
  }
};


import * as XLSX from "xlsx";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";

const XLSX_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
];

function buildWorkbook(cards, transactions) {
  const workbook = XLSX.utils.book_new();

  // 1. Cards sheet
  const cardsData = cards.map((card) => ({
    card_number: card.number || card.card_number || "",
    current_amount: card.amount ?? card.current_amount ?? 0,
  }));
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(cardsData), "Cards");

  // 2. Transactions sheet
  const transactionsData = transactions.map((tx) => {
    const card = cards.find((c) => c.id === tx.cardId);
    return {
      card_number: card?.number || card?.card_number || tx.cardId,
      title: tx.title || "",
      type: tx.type || "",
      category: tx.category || "",
      amount: tx.amount || 0,
      date: tx.date || "",
      scheduled: tx.scheduled ? "Yes" : "No",
      isAffect: tx.isAffect ? "Yes" : "No",
      includeInExpected: tx.includeInExpected !== false ? "Yes" : "No",
    };
  });
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(transactionsData), "Transactions");

  // 3-5. Limits / Plans / Wishes sheets
  ["limits", "plans", "wishes"].forEach((type) => {
    const sheetName = type.charAt(0).toUpperCase() + type.slice(1);
    const rows = [];
    cards.forEach((card) => {
      (card[type] || []).forEach((item) => {
        rows.push({
          card_number: card.number || card.card_number || "",
          month: item.month || "",
          amount: (type === "wishes" ? item.targetAmount : item.amount) || 0,
        });
      });
    });
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ card_number: "", month: "", amount: "" }]),
      sheetName
    );
  });

  return workbook;
}

async function writeWorkbookAndShare(workbook, fileName) {
  const base64 = XLSX.write(workbook, { type: "base64", bookType: "xlsx" });
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: "base64" });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: XLSX_MIME_TYPES[0],
      dialogTitle: fileName,
    });
  }
  return file.uri;
}

/**
 * Export all financial data to an Excel file and open the native share sheet.
 */
export const exportToExcel = async (cards, transactions) => {
  const workbook = buildWorkbook(cards, transactions);
  const fileName = `financial_data_${new Date().toISOString().split("T")[0]}.xlsx`;
  return writeWorkbookAndShare(workbook, fileName);
};

/**
 * Open the document picker, read the selected file and return structured data.
 * Returns null if the user cancels.
 */
export const pickAndParseExcelFile = async () => {
  const result = await DocumentPicker.getDocumentAsync({
    type: XLSX_MIME_TYPES,
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.length) return null;

  const file = new File(result.assets[0].uri);
  const base64 = await file.base64();
  return parseExcelBase64(base64);
};

function parseExcelBase64(base64) {
  const workbook = XLSX.read(base64, { type: "base64" });

  const result = { cards: [], transactions: [], limits: [], plans: [], wishes: [] };

  if (workbook.SheetNames.includes("Cards")) {
    const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets["Cards"]);
    result.cards = jsonData
      .map((row) => ({
        card_number: String(row.card_number || "").trim(),
        current_amount: Number(row.current_amount) || 0,
      }))
      .filter((c) => c.card_number);
  }

  if (workbook.SheetNames.includes("Transactions")) {
    const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets["Transactions"]);
    result.transactions = jsonData
      .map((row) => ({
        card_number: String(row.card_number || "").trim(),
        title: String(row.title || "").trim(),
        type: String(row.type || "").trim().toLowerCase(),
        category: String(row.category || "").trim(),
        amount: Number(row.amount) || 0,
        date: row.date || new Date().toISOString(),
        scheduled: String(row.scheduled || "").toLowerCase() === "yes",
        isAffect: String(row.isAffect || "").toLowerCase() === "yes",
        includeInExpected: String(row.includeInExpected || "yes").toLowerCase() !== "no",
      }))
      .filter((tx) => tx.title && tx.amount > 0);
  }

  ["limits", "plans", "wishes"].forEach((type) => {
    const sheetName = type.charAt(0).toUpperCase() + type.slice(1);
    if (workbook.SheetNames.includes(sheetName)) {
      const jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);
      result[type] = jsonData
        .map((row) => ({
          card_number: String(row.card_number || "").trim(),
          month: String(row.month || "").trim(),
          amount: Number(row.amount) || 0,
        }))
        .filter((r) => r.card_number && r.month && r.amount > 0);
    }
  });

  return result;
}

/**
 * Validate imported data before saving
 */
export const validateImportData = (data, existingCards = []) => {
  const errors = [];
  const warnings = [];

  if (data.cards && data.cards.length > 0) {
    data.cards.forEach((card, i) => {
      if (!card.card_number) {
        errors.push(`Cards row ${i + 1}: Missing card number`);
      }
      if (card.current_amount < 0) {
        warnings.push(`Cards row ${i + 1}: Negative balance (${card.current_amount})`);
      }
    });
  }

  if (data.transactions && data.transactions.length > 0) {
    const validTypes = ["cost", "revenue"];
    data.transactions.forEach((tx, i) => {
      if (!tx.card_number) {
        errors.push(`Transactions row ${i + 1}: Missing card number`);
      }
      if (!tx.title) {
        errors.push(`Transactions row ${i + 1}: Missing title`);
      }
      if (!validTypes.includes(tx.type)) {
        errors.push(`Transactions row ${i + 1}: Invalid type "${tx.type}" (must be "cost" or "revenue")`);
      }
      if (tx.amount <= 0) {
        errors.push(`Transactions row ${i + 1}: Amount must be greater than 0`);
      }
    });
  }

  ["limits", "plans", "wishes"].forEach((type) => {
    if (data[type] && data[type].length > 0) {
      data[type].forEach((item, i) => {
        if (!item.card_number) {
          errors.push(`${type.charAt(0).toUpperCase() + type.slice(1)} row ${i + 1}: Missing card number`);
        }
        if (!item.month || !/^\d{4}-\d{2}$/.test(item.month)) {
          errors.push(`${type.charAt(0).toUpperCase() + type.slice(1)} row ${i + 1}: Invalid month format (use YYYY-MM)`);
        }
        if (item.amount <= 0) {
          errors.push(`${type.charAt(0).toUpperCase() + type.slice(1)} row ${i + 1}: Amount must be greater than 0`);
        }
      });
    }
  });

  const allCardNumbers = new Set([
    ...data.cards.map((c) => c.card_number),
    ...existingCards.map((c) => c.number || c.card_number),
  ]);

  [...data.transactions, ...data.limits, ...data.plans, ...data.wishes].forEach((item) => {
    if (item.card_number && !allCardNumbers.has(item.card_number)) {
      warnings.push(`Card number "${item.card_number}" not found - will be skipped unless card is imported`);
    }
  });

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    summary: {
      cards: data.cards?.length || 0,
      transactions: data.transactions?.length || 0,
      limits: data.limits?.length || 0,
      plans: data.plans?.length || 0,
      wishes: data.wishes?.length || 0,
    },
  };
};

/**
 * Generate and share a template Excel file for import
 */
export const downloadTemplate = async () => {
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ card_number: "1234-5678-9012-3456", current_amount: 1000 }]),
    "Cards"
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([
      {
        card_number: "1234-5678-9012-3456",
        title: "Groceries",
        type: "cost",
        category: "Food",
        amount: 50,
        date: "2025-01-15",
        scheduled: "No",
        isAffect: "No",
        includeInExpected: "Yes",
      },
    ]),
    "Transactions"
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ card_number: "1234-5678-9012-3456", month: "2025-01", amount: 500 }]),
    "Limits"
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ card_number: "1234-5678-9012-3456", month: "2025-01", amount: 1000 }]),
    "Plans"
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet([{ card_number: "1234-5678-9012-3456", month: "2025-12", amount: 5000 }]),
    "Wishes"
  );

  return writeWorkbookAndShare(workbook, "import_template.xlsx");
};

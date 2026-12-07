import { useState, useEffect } from "react";
import { db } from "../firebase/client";
import { doc, updateDoc } from "firebase/firestore";

const CATEGORIES = ["Markets", "Transfers", "Parking", "Salary", "Kredit", "Enjoyment", "Other"];

export default function CardCategoryLimitModal({ card, onClose, onUpdate }) {
  const [categoryLimits, setCategoryLimits] = useState([]);
  const [newMonth, setNewMonth] = useState("");
  const [newCategory, setNewCategory] = useState(CATEGORIES[0]);
  const [newAmount, setNewAmount] = useState("");
  const [editingKey, setEditingKey] = useState(null); // `${month}|${category}` of the entry being edited

  useEffect(() => {
    if (card && card.categoryLimits) {
      setCategoryLimits(card.categoryLimits);
    }
  }, [card]);

  const formatMonthLabel = (monthKey) => {
    const [year, month] = monthKey.split('-');
    const date = new Date(year, parseInt(month) - 1);
    return date.toLocaleString('default', { month: 'short' }) + ' ' + year;
  };

  const keyOf = (l) => `${l.month}|${l.category}`;

  const handleEdit = (limit) => {
    const key = keyOf(limit);
    if (editingKey === key) return;

    setNewMonth(limit.month);
    setNewCategory(limit.category);
    setNewAmount(limit.amount.toString());
    setEditingKey(key);
  };

  const handleCancelEdit = () => {
    setNewMonth("");
    setNewCategory(CATEGORIES[0]);
    setNewAmount("");
    setEditingKey(null);
  };

  const handleAdd = () => {
    if (newMonth && newCategory && newAmount) {
      const key = `${newMonth}|${newCategory}`;
      const exists = categoryLimits.find((l) => keyOf(l) === key);

      if (exists && editingKey === key) {
        // Update existing limit (editing mode)
        const updated = categoryLimits.map((l) =>
          keyOf(l) === key ? { ...l, amount: Number(newAmount) } : l
        );
        setCategoryLimits(updated);
      } else if (exists && editingKey !== key) {
        alert(`A "${newCategory}" limit already exists for ${formatMonthLabel(newMonth)}. Please edit the existing limit instead.`);
        return;
      } else {
        setCategoryLimits([...categoryLimits, { month: newMonth, category: newCategory, amount: Number(newAmount) }]);
      }
      handleCancelEdit();
    }
  };

  const handleDelete = (limit) => {
    setCategoryLimits(categoryLimits.filter((l) => keyOf(l) !== keyOf(limit)));
  };

  const handleSave = async () => {
    try {
      await updateDoc(doc(db, "cards", card.id), { categoryLimits });
      onUpdate({ ...card, categoryLimits });
      onClose();
    } catch (err) {
      console.error("Failed to update category limits", err);
      alert("Failed to save category limits. Please try again.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center items-center">
      {/* Backdrop div */}
      <div
        className="absolute w-full h-full bg-gray-500"
        style={{ opacity: 0.5 }}
        onClick={onClose}
      />
      {/* Modal content */}
      <div className="relative bg-white p-6 rounded-xl w-96 shadow-xl max-w-[90vw] max-h-[90vh] overflow-y-auto">
        <h2 className="text-xl font-semibold mb-6 text-gray-900">Category Spending Limits</h2>

        {/* Add/Edit Limit */}
        <div className="mb-6 p-4 bg-gray-50 rounded-lg">
          <h3 className="text-sm font-medium text-gray-700 mb-3">
            {editingKey ? `Edit "${newCategory}" Limit for ${formatMonthLabel(newMonth)}` : "Add New Category Limit"}
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Month
              </label>
              <input
                type="month"
                value={newMonth}
                onChange={(e) => setNewMonth(e.target.value)}
                disabled={editingKey !== null}
                className={`border border-gray-300 p-2 w-full rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 ${
                  editingKey !== null ? "bg-gray-100 cursor-not-allowed" : ""
                }`}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Category
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                disabled={editingKey !== null}
                className={`border border-gray-300 p-2 w-full rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500 ${
                  editingKey !== null ? "bg-gray-100 cursor-not-allowed" : ""
                }`}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Limit Amount (₼)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="50.00"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                className="border border-gray-300 p-2 w-full rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-red-500"
              />
            </div>
            <div className="flex gap-2">
              {editingKey && (
                <button
                  onClick={handleCancelEdit}
                  className="flex-1 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                onClick={handleAdd}
                disabled={!newMonth || !newCategory || !newAmount}
                className={`flex-1 px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
                  newMonth && newCategory && newAmount
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "bg-gray-300 text-gray-500 cursor-not-allowed"
                }`}
              >
                {editingKey ? "Update Limit" : "Add Limit"}
              </button>
            </div>
          </div>
        </div>

        {/* Existing Limits */}
        <div className="mb-6">
          <h3 className="text-sm font-medium text-gray-700 mb-3">Current Category Limits</h3>
          {categoryLimits.length === 0 ? (
            <div className="text-center text-gray-500 py-4 text-sm">No category limits set</div>
          ) : (
            <div className="space-y-2">
              {categoryLimits.map((limit) => (
                <div
                  key={keyOf(limit)}
                  className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-lg"
                >
                  <div>
                    <div className="font-medium text-gray-900">{limit.category} — {formatMonthLabel(limit.month)}</div>
                    <div className="text-sm text-gray-500">Limit: {limit.amount.toFixed(2)} ₼</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleEdit(limit)}
                      className={`p-2 rounded-lg transition-colors ${
                        editingKey === keyOf(limit)
                          ? "text-blue-700 bg-blue-100 cursor-pointer"
                          : "text-blue-600 hover:bg-blue-50 cursor-pointer"
                      }`}
                      title={editingKey === keyOf(limit) ? "Currently editing" : "Edit Limit"}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 011.415 3.621L12 15l-4 1 1-4 8.879-7.879a2.121 2.121 0 011.415-.621z"/>
                      </svg>
                    </button>
                    <button
                      onClick={() => {
                        if (editingKey === keyOf(limit)) {
                          handleCancelEdit();
                        }
                        handleDelete(limit);
                      }}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Delete Limit"
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Buttons */}
        <div className="flex justify-between gap-3">
          <button
            className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg font-medium hover:bg-gray-300 transition-colors flex-1 cursor-pointer"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-6 py-2.5 bg-red-600 text-white rounded-lg font-medium hover:bg-red-700 transition-colors flex-1 cursor-pointer"
          >
            Save Category Limits
          </button>
        </div>
      </div>
    </div>
  );
}

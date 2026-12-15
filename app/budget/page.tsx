"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import AdminNav from "@/components/AdminNav";

interface DecodedToken {
  id: string;
  email: string;
  role: string;
  exp: number;
  iat: number;
}

type Expense = {
  _id: string;
  title: string;
  category: string;
  amount: number;
  spentAt: string;
  notes?: string;
};

type Summary = {
  month: string;
  orders: {
    revenue: number;
    confirmedRevenue: number;
    pendingRevenue: number;
    cancelledRevenue: number;
    count: number;
    confirmedCount: number;
    pendingCount: number;
    cancelledCount: number;
  };
  expenses: {
    total: number;
    count: number;
    byCategory: { category: string; count: number; total: number }[];
  };
  net: number;
};

const CATEGORIES = [
  { value: "ads", label: "Ads" },
  { value: "packaging", label: "Packaging" },
  { value: "materials", label: "Materials" },
  { value: "shipping", label: "Shipping" },
  { value: "salary", label: "Salary" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities" },
  { value: "other", label: "Other" },
] as const;

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function todayInput() {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(n: number) {
  return `Rs ${Math.round(n || 0).toLocaleString("en-PK")}`;
}

function formatDate(value?: string) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-PK", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function categoryLabel(value: string) {
  return CATEGORIES.find((c) => c.value === value)?.label || value;
}

export default function BudgetPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [month, setMonth] = useState(currentMonth);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("ads");
  const [amount, setAmount] = useState("");
  const [spentAt, setSpentAt] = useState(todayInput);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("adminToken");
    if (!token) {
      router.push("/");
      return;
    }

    try {
      const decoded = jwtDecode<DecodedToken>(token);
      if (
        decoded &&
        decoded.role === "admin" &&
        decoded.exp * 1000 > Date.now()
      ) {
        setIsAdmin(true);
        setAdminEmail(decoded.email);
      } else {
        localStorage.removeItem("adminToken");
        router.push("/");
      }
    } catch {
      localStorage.removeItem("adminToken");
      router.push("/");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadBudget = useCallback(async (selectedMonth: string) => {
    setFetching(true);
    setError("");
    try {
      const [summaryRes, expensesRes] = await Promise.all([
        fetch(`/api/budget/summary?month=${encodeURIComponent(selectedMonth)}`),
        fetch(`/api/budget/expenses?month=${encodeURIComponent(selectedMonth)}`),
      ]);
      const summaryData = await summaryRes.json();
      const expensesData = await expensesRes.json();

      if (!summaryRes.ok) {
        setError(summaryData.message || "Failed to load summary");
        setSummary(null);
      } else {
        setSummary(summaryData);
      }

      if (!expensesRes.ok) {
        setError((prev) => prev || expensesData.message || "Failed to load expenses");
        setExpenses([]);
      } else {
        setExpenses(expensesData.expenses || []);
      }
    } catch {
      setError("Failed to load budget data");
      setSummary(null);
      setExpenses([]);
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    void loadBudget(month);
  }, [isAdmin, month, loadBudget]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    router.push("/");
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/budget/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          amount: Number(amount),
          spentAt,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to add expense");
        return;
      }

      setNotice(data.message || "Expense added.");
      setTitle("");
      setAmount("");
      setNotes("");
      setSpentAt(todayInput());
      setCategory("ads");
      await loadBudget(month);
    } catch {
      setError("Failed to add expense");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this expense?")) return;
    setDeletingId(id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/budget/expenses/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to delete expense");
        return;
      }
      setNotice(data.message || "Expense deleted.");
      await loadBudget(month);
    } catch {
      setError("Failed to delete expense");
    } finally {
      setDeletingId("");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading budget...
      </div>
    );
  }

  if (!isAdmin) return null;

  return (
    <div className="min-h-screen p-6">
      <AdminNav
        email={adminEmail}
        active="budget"
        onLogout={handleLogout}
      />

      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Budget</h2>
            <p className="text-sm text-[var(--muted)]">
              Monthly order revenue and expenses
            </p>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-[var(--muted)]">Month</span>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5"
            />
          </label>
        </div>

        {error ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {notice}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted)]">Order revenue</p>
            <p className="mt-1 text-xl font-semibold">
              {fetching ? "…" : formatMoney(summary?.orders.revenue || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {summary
                ? `${summary.orders.count} active · ${summary.orders.confirmedCount} confirmed`
                : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted)]">Confirmed revenue</p>
            <p className="mt-1 text-xl font-semibold text-[var(--success)]">
              {fetching
                ? "…"
                : formatMoney(summary?.orders.confirmedRevenue || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Pending: {formatMoney(summary?.orders.pendingRevenue || 0)}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted)]">Expenses</p>
            <p className="mt-1 text-xl font-semibold text-[var(--warn)]">
              {fetching ? "…" : formatMoney(summary?.expenses.total || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {summary?.expenses.count || 0} entries
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted)]">Net</p>
            <p
              className={`mt-1 text-xl font-semibold ${
                (summary?.net || 0) >= 0
                  ? "text-[var(--success)]"
                  : "text-[var(--danger)]"
              }`}
            >
              {fetching ? "…" : formatMoney(summary?.net || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Revenue − expenses
            </p>
          </div>
        </div>

        {summary?.expenses.byCategory?.length ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <h3 className="mb-3 font-semibold">Expenses by category</h3>
            <div className="flex flex-wrap gap-2">
              {summary.expenses.byCategory.map((row) => (
                <div
                  key={row.category}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-sm"
                >
                  <span className="text-[var(--ink-soft)]">
                    {categoryLabel(row.category)}
                  </span>
                  <span className="ml-2 font-medium">
                    {formatMoney(row.total)}
                  </span>
                  <span className="ml-1 text-xs text-[var(--muted)]">
                    ({row.count})
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <form
          onSubmit={handleAddExpense}
          className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
        >
          <h3 className="font-semibold">Add expense</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-[var(--muted)]">Title</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Facebook ads"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Amount (Rs)</span>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Date</span>
              <input
                required
                type="date"
                value={spentAt}
                onChange={(e) => setSpentAt(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
              <span className="text-[var(--muted)]">Notes (optional)</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submitting ? "Saving..." : "Add expense"}
          </button>
        </form>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <h3 className="mb-3 font-semibold">
            Expenses this month
            {fetching ? "…" : ` (${expenses.length})`}
          </h3>
          {expenses.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              No expenses for this month yet.
            </p>
          ) : (
            <div className="space-y-2">
              {expenses.map((expense) => (
                <div
                  key={expense._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{expense.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {categoryLabel(expense.category)} ·{" "}
                      {formatDate(expense.spentAt)}
                      {expense.notes ? ` · ${expense.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-[var(--warn)]">
                      {formatMoney(expense.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(expense._id)}
                      disabled={deletingId === expense._id}
                      className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-60"
                    >
                      {deletingId === expense._id ? "…" : "Delete"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

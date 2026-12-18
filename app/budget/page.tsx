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

type Income = {
  _id: string;
  title: string;
  category: string;
  amount: number;
  receivedAt: string;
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
  income: {
    total: number;
    count: number;
    byCategory: { category: string; count: number; total: number }[];
  };
  expenses: {
    total: number;
    count: number;
    byCategory: { category: string; count: number; total: number }[];
  };
  totalIncome: number;
  net: number;
};

const EXPENSE_CATEGORIES = [
  { value: "ads", label: "Ads" },
  { value: "packaging", label: "Packaging" },
  { value: "materials", label: "Materials" },
  { value: "shipping", label: "Shipping" },
  { value: "salary", label: "Salary" },
  { value: "rent", label: "Rent" },
  { value: "utilities", label: "Utilities" },
  { value: "other", label: "Other" },
] as const;

const INCOME_CATEGORIES = [
  { value: "sales", label: "Sales / earnings" },
  { value: "refund", label: "Refund received" },
  { value: "investment", label: "Investment" },
  { value: "commission", label: "Commission" },
  { value: "other", label: "Other income" },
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

function expenseCategoryLabel(value: string) {
  return EXPENSE_CATEGORIES.find((c) => c.value === value)?.label || value;
}

function incomeCategoryLabel(value: string) {
  return INCOME_CATEGORIES.find((c) => c.value === value)?.label || value;
}

export default function BudgetPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [month, setMonth] = useState(currentMonth);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submittingExpense, setSubmittingExpense] = useState(false);
  const [submittingIncome, setSubmittingIncome] = useState(false);
  const [deletingId, setDeletingId] = useState("");

  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("ads");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(todayInput);
  const [expenseNotes, setExpenseNotes] = useState("");

  const [incomeTitle, setIncomeTitle] = useState("");
  const [incomeCategory, setIncomeCategory] = useState("sales");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeDate, setIncomeDate] = useState(todayInput);
  const [incomeNotes, setIncomeNotes] = useState("");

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
      const [summaryRes, expensesRes, incomeRes] = await Promise.all([
        fetch(`/api/budget/summary?month=${encodeURIComponent(selectedMonth)}`),
        fetch(`/api/budget/expenses?month=${encodeURIComponent(selectedMonth)}`),
        fetch(`/api/budget/income?month=${encodeURIComponent(selectedMonth)}`),
      ]);
      const summaryData = await summaryRes.json();
      const expensesData = await expensesRes.json();
      const incomeData = await incomeRes.json();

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

      if (!incomeRes.ok) {
        setError((prev) => prev || incomeData.message || "Failed to load income");
        setIncomes([]);
      } else {
        setIncomes(incomeData.incomes || []);
      }
    } catch {
      setError("Failed to load budget data");
      setSummary(null);
      setExpenses([]);
      setIncomes([]);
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
    setSubmittingExpense(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/budget/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: expenseTitle,
          category: expenseCategory,
          amount: Number(expenseAmount),
          spentAt: expenseDate,
          notes: expenseNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to add expense");
        return;
      }

      setNotice(data.message || "Expense added.");
      setExpenseTitle("");
      setExpenseAmount("");
      setExpenseNotes("");
      setExpenseDate(todayInput());
      setExpenseCategory("ads");
      await loadBudget(month);
    } catch {
      setError("Failed to add expense");
    } finally {
      setSubmittingExpense(false);
    }
  };

  const handleAddIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingIncome(true);
    setError("");
    setNotice("");

    try {
      const res = await fetch("/api/budget/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: incomeTitle,
          category: incomeCategory,
          amount: Number(incomeAmount),
          receivedAt: incomeDate,
          notes: incomeNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to add income");
        return;
      }

      setNotice(data.message || "Income added.");
      setIncomeTitle("");
      setIncomeAmount("");
      setIncomeNotes("");
      setIncomeDate(todayInput());
      setIncomeCategory("sales");
      await loadBudget(month);
    } catch {
      setError("Failed to add income");
    } finally {
      setSubmittingIncome(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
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

  const handleDeleteIncome = async (id: string) => {
    if (!window.confirm("Delete this income entry?")) return;
    setDeletingId(id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/budget/income/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to delete income");
        return;
      }
      setNotice(data.message || "Income deleted.");
      await loadBudget(month);
    } catch {
      setError("Failed to delete income");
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
              Monthly order revenue, other income, and expenses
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

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
            <p className="text-sm text-[var(--muted)]">Other income</p>
            <p className="mt-1 text-xl font-semibold text-[var(--success)]">
              {fetching ? "…" : formatMoney(summary?.income.total || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {summary?.income.count || 0} entries
            </p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <p className="text-sm text-[var(--muted)]">Total income</p>
            <p className="mt-1 text-xl font-semibold text-[var(--success)]">
              {fetching ? "…" : formatMoney(summary?.totalIncome || 0)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Orders + other income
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
              Total income − expenses
            </p>
          </div>
        </div>

        {summary?.income.byCategory?.length ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
            <h3 className="mb-3 font-semibold">Income by category</h3>
            <div className="flex flex-wrap gap-2">
              {summary.income.byCategory.map((row) => (
                <div
                  key={row.category}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-sm"
                >
                  <span className="text-[var(--ink-soft)]">
                    {incomeCategoryLabel(row.category)}
                  </span>
                  <span className="ml-2 font-medium text-[var(--success)]">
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
                    {expenseCategoryLabel(row.category)}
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
          onSubmit={handleAddIncome}
          className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4"
        >
          <h3 className="font-semibold">Add income / earnings</h3>
          <p className="text-xs text-[var(--muted)]">
            Money you receive or earn outside automatic order totals
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-sm sm:col-span-2">
              <span className="text-[var(--muted)]">Title</span>
              <input
                required
                value={incomeTitle}
                onChange={(e) => setIncomeTitle(e.target.value)}
                placeholder="e.g. COD settlement, cash sale"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Category</span>
              <select
                value={incomeCategory}
                onChange={(e) => setIncomeCategory(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              >
                {INCOME_CATEGORIES.map((c) => (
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
                value={incomeAmount}
                onChange={(e) => setIncomeAmount(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Date</span>
              <input
                required
                type="date"
                value={incomeDate}
                onChange={(e) => setIncomeDate(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
              <span className="text-[var(--muted)]">Notes (optional)</span>
              <input
                value={incomeNotes}
                onChange={(e) => setIncomeNotes(e.target.value)}
                placeholder="Optional note"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={submittingIncome}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submittingIncome ? "Saving..." : "Add income"}
          </button>
        </form>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <h3 className="mb-3 font-semibold">
            Income this month
            {fetching ? "…" : ` (${incomes.length})`}
          </h3>
          {incomes.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              No income entries for this month yet.
            </p>
          ) : (
            <div className="space-y-2">
              {incomes.map((income) => (
                <div
                  key={income._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{income.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {incomeCategoryLabel(income.category)} ·{" "}
                      {formatDate(income.receivedAt)}
                      {income.notes ? ` · ${income.notes}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-[var(--success)]">
                      +{formatMoney(income.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteIncome(income._id)}
                      disabled={deletingId === income._id}
                      className="rounded-lg border border-[var(--line)] px-2 py-1 text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-60"
                    >
                      {deletingId === income._id ? "…" : "Delete"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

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
                value={expenseTitle}
                onChange={(e) => setExpenseTitle(e.target.value)}
                placeholder="e.g. Facebook ads"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Category</span>
              <select
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              >
                {EXPENSE_CATEGORIES.map((c) => (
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
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-[var(--muted)]">Date</span>
              <input
                required
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm sm:col-span-2 lg:col-span-3">
              <span className="text-[var(--muted)]">Notes (optional)</span>
              <input
                value={expenseNotes}
                onChange={(e) => setExpenseNotes(e.target.value)}
                placeholder="Optional note"
                className="rounded-lg border border-[var(--line)] px-3 py-2"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={submittingExpense}
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {submittingExpense ? "Saving..." : "Add expense"}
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
                      {expenseCategoryLabel(expense.category)} ·{" "}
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
                      onClick={() => handleDeleteExpense(expense._id)}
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

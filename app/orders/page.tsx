"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";

type SortOption = "newest" | "oldest" | "price-high" | "price-low";
type ConfirmationFilter = "all" | "pending" | "confirmed" | "cancelled";

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "price-high", label: "Price: high to low" },
  { value: "price-low", label: "Price: low to high" },
];

const CONFIRMATION_FILTERS: { value: ConfirmationFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

interface DecodedToken {
  id: string;
  email: string;
  role: string;
  exp: number;
  iat: number;
}

interface OrderItem {
  id?: number | string;
  title: string;
  color?: string;
  qty: number;
  unit: number;
  lineTotal: number;
}

interface Order {
  orderId: string;
  fullName: string;
  email?: string;
  phone: string;
  address: string;
  province?: string;
  city?: string;
  notes?: string;
  items: OrderItem[];
  subtotal: number;
  delivery: number;
  total: number;
  emailed: boolean;
  whatsappSent?: boolean;
  whatsappReason?: string;
  confirmationStatus?: "pending" | "confirmed" | "cancelled";
  tcsConsignmentNo?: string;
  runCourierConsignmentNo?: string;
  createdAt?: string;
}

function formatMoney(value: number) {
  return `Rs ${Number(value || 0).toLocaleString("en-PK")}`;
}

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function whatsappLabel(order: Order) {
  if (order.whatsappSent) return "WhatsApp sent";
  if (order.whatsappReason === "sending") return "Sending…";
  if (order.whatsappReason === "invalid_phone") return "Invalid phone";
  if (order.whatsappReason && order.whatsappReason !== "not_attempted") {
    return `WA failed: ${order.whatsappReason}`;
  }
  return "WhatsApp pending";
}

function confirmationLabel(status?: string) {
  if (status === "confirmed") return "Confirmed";
  if (status === "cancelled") return "Cancelled";
  return "Pending";
}

function confirmationClass(status?: string) {
  if (status === "confirmed") return "text-green-700";
  if (status === "cancelled") return "text-red-700";
  return "text-amber-700";
}

function orderTime(order: Order) {
  const value = order.createdAt ? new Date(order.createdAt).getTime() : 0;
  return Number.isFinite(value) ? value : 0;
}

function sortOrders(orders: Order[], sortBy: SortOption) {
  const sorted = [...orders];
  sorted.sort((a, b) => {
    if (sortBy === "oldest") return orderTime(a) - orderTime(b);
    if (sortBy === "price-high") return (b.total || 0) - (a.total || 0);
    if (sortBy === "price-low") return (a.total || 0) - (b.total || 0);
    return orderTime(b) - orderTime(a);
  });
  return sorted;
}

function dayStartMs(value: string) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  const time = date.getTime();
  return Number.isFinite(time) ? time : null;
}

function dayEndMs(value: string) {
  if (!value) return null;
  const date = new Date(`${value}T23:59:59.999`);
  const time = date.getTime();
  return Number.isFinite(time) ? time : null;
}

function filterOrders(
  orders: Order[],
  confirmationFilter: ConfirmationFilter,
  dateFrom: string,
  dateTo: string,
) {
  const fromMs = dayStartMs(dateFrom);
  const toMs = dayEndMs(dateTo);

  return orders.filter((order) => {
    const status = order.confirmationStatus || "pending";
    if (confirmationFilter !== "all" && status !== confirmationFilter) {
      return false;
    }

    const created = orderTime(order);
    if (fromMs != null && created < fromMs) return false;
    if (toMs != null && created > toMs) return false;
    return true;
  });
}

export default function OrdersPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [waStatus, setWaStatus] = useState("Auto WhatsApp idle");
  const [pending, setPending] = useState(0);
  const [botConfigured, setBotConfigured] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [confirmationFilter, setConfirmationFilter] =
    useState<ConfirmationFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const sendingRef = useRef(false);
  const cancelledRef = useRef(false);

  const filteredOrders = useMemo(
    () => filterOrders(orders, confirmationFilter, dateFrom, dateTo),
    [orders, confirmationFilter, dateFrom, dateTo],
  );

  const sortedOrders = useMemo(
    () => sortOrders(filteredOrders, sortBy),
    [filteredOrders, sortBy],
  );

  const filtersActive =
    confirmationFilter !== "all" || Boolean(dateFrom) || Boolean(dateTo);

  const clearFilters = () => {
    setConfirmationFilter("all");
    setDateFrom("");
    setDateTo("");
  };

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
    } catch (err) {
      console.error("Invalid token:", err);
      localStorage.removeItem("adminToken");
      router.push("/");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const loadOrders = useCallback(async () => {
    setFetching(true);
    setError("");
    try {
      const res = await fetch("/api/orders");
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to load orders");
        setOrders([]);
        return;
      }
      setOrders(data.orders || []);
    } catch (err) {
      console.error(err);
      setError("Could not reach the server");
      setOrders([]);
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) loadOrders();
  }, [isAdmin, loadOrders]);

  useEffect(() => {
    if (!isAdmin) return;

    cancelledRef.current = false;

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      });

    const runQueue = async () => {
      if (sendingRef.current || cancelledRef.current) return;
      sendingRef.current = true;

      try {
        const statusRes = await fetch("/api/whatsapp/send-next");
        const statusData = await statusRes.json();
        setBotConfigured(Boolean(statusData.botConfigured));
        setPending(Number(statusData.pending || 0));

        if (!statusData.botConfigured) {
          setWaStatus(
            "WhatsApp bot env missing in admin (.env.local). Storefront send still works.",
          );
          return;
        }

        while (!cancelledRef.current) {
          setWaStatus("Checking for pending WhatsApp confirmations…");
          const res = await fetch("/api/whatsapp/send-next", {
            method: "POST",
          });
          const data = await res.json();
          setPending(Number(data.pending || 0));

          if (data.done || data.reason === "none_pending") {
            setWaStatus("All pending WhatsApp confirmations are done.");
            await loadOrders();
            break;
          }

          if (data.sent) {
            setWaStatus(
              `Sent to ${data.fullName || data.phone}. Waiting before next… (${data.pending} left)`,
            );
          } else {
            setWaStatus(
              `Skipped/failed ${data.orderId || ""} (${data.reason}). Waiting before next… (${data.pending} left)`,
            );
          }

          await loadOrders();
          const delayMs = Number(data.delayMs || 75000);
          const jitter = Math.floor(15000 * Math.random());
          await wait(delayMs + jitter);
        }
      } catch (err) {
        console.error(err);
        setWaStatus("Auto WhatsApp paused due to a network/server error.");
      } finally {
        sendingRef.current = false;
      }
    };

    runQueue();
    const interval = setInterval(() => {
      if (!sendingRef.current && !cancelledRef.current) {
        runQueue();
      }
    }, 120000);

    return () => {
      cancelledRef.current = true;
      clearInterval(interval);
    };
  }, [isAdmin, loadOrders]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    router.push("/");
  };

  const deleteOrder = async (order: Order) => {
    if (deletingId) return;

    const courierNotes = [
      order.tcsConsignmentNo ? `TCS (CN ${order.tcsConsignmentNo})` : "",
      order.runCourierConsignmentNo
        ? `Run Courier (CN ${order.runCourierConsignmentNo})`
        : "",
    ].filter(Boolean);
    const courierNote = courierNotes.length
      ? `\n\nThis order was already sent to ${courierNotes.join(" and ")}. Deleting it only removes it from Hilyah Admin.`
      : "";
    const confirmed = window.confirm(
      `Delete the order for ${order.fullName}? This cannot be undone.${courierNote}`,
    );
    if (!confirmed) return;

    setDeletingId(order.orderId);
    setError("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to delete order");
        return;
      }
      setOrders((current) =>
        current.filter((item) => item.orderId !== order.orderId),
      );
    } catch (err) {
      console.error(err);
      setError("Could not reach the server");
    } finally {
      setDeletingId("");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading orders...
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen p-6">
      <div className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Hilyah Admin</h1>
          <p className="text-sm text-gray-500">{adminEmail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard"
            className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            Products
          </Link>
          <Link
            href="/orders"
            className="rounded-lg border border-[var(--accent)] bg-blue-50 px-3 py-1.5 text-sm text-[var(--accent)]"
          >
            Orders
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
          >
            Log out
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Orders</h2>
            <p className="text-sm text-gray-500">
              {fetching
                ? "Loading received orders..."
                : filtersActive
                  ? `Showing ${sortedOrders.length} of ${orders.length} order${orders.length === 1 ? "" : "s"}`
                  : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
            </p>
          </div>
          <Link
            href="/orders/new"
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            Create order
          </Link>
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[var(--line)] bg-white p-4 shadow-sm">
          <label className="flex flex-col gap-1 text-sm text-gray-600">
            <span>Confirmation</span>
            <select
              value={confirmationFilter}
              onChange={(event) =>
                setConfirmationFilter(event.target.value as ConfirmationFilter)
              }
              className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm text-[var(--ink)]"
            >
              {CONFIRMATION_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-600">
            <span>From date</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-600">
            <span>To date</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-600">
            <span>Sort by</span>
            <select
              value={sortBy}
              onChange={(event) =>
                setSortBy(event.target.value as SortOption)
              }
              className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm text-[var(--ink)]"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {filtersActive ? (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div
          className={`rounded-xl border px-4 py-3 text-sm shadow-sm ${
            botConfigured
              ? "border-blue-200 bg-blue-50 text-blue-900"
              : "border-amber-300 bg-amber-50 text-amber-900"
          }`}
        >
          <p className="font-medium">Auto WhatsApp (one by one)</p>
          <p className="mt-1">{waStatus}</p>
          <p className="mt-1 text-xs opacity-80">
            Pending queue: {pending}. Delay ~75s+ between messages to reduce ban
            risk. Storefront WhatsApp send is unchanged.
          </p>
        </div>

        {error ? (
          <p className="rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {!fetching && !error && orders.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
            No orders yet.
          </div>
        ) : null}

        {!fetching && !error && orders.length > 0 && sortedOrders.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-white p-8 text-center text-sm text-gray-500 shadow-sm">
            No orders match these filters.
          </div>
        ) : null}

        <div className="space-y-3">
          {sortedOrders.map((order) => (
            <article
              key={order.orderId}
              className="rounded-xl border border-[var(--line)] bg-white shadow-sm"
            >
              <Link
                href={`/orders/${order.orderId}`}
                className="block p-4 transition hover:bg-blue-50/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold">{order.fullName}</p>
                    <p className="text-sm text-gray-500">
                      {order.phone}
                      {order.city ? ` · ${order.city}` : ""}
                      {order.province ? `, ${order.province}` : ""}
                    </p>
                    <p className="truncate text-xs text-gray-400">
                      {order.orderId}
                    </p>
                    <p
                      className={`text-xs font-medium ${confirmationClass(order.confirmationStatus)}`}
                    >
                      Confirmation: {confirmationLabel(order.confirmationStatus)}
                    </p>
                    <p
                      className={`text-xs font-medium ${
                        order.whatsappSent ? "text-green-700" : "text-amber-700"
                      }`}
                    >
                      {whatsappLabel(order)}
                    </p>
                    {order.tcsConsignmentNo ? (
                      <p className="text-xs font-medium text-green-700">
                        TCS CN {order.tcsConsignmentNo}
                      </p>
                    ) : null}
                    {order.runCourierConsignmentNo ? (
                      <p className="text-xs font-medium text-green-700">
                        Run Courier CN {order.runCourierConsignmentNo}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatMoney(order.total)}</p>
                    <p className="text-xs text-gray-500">
                      {formatDate(order.createdAt)}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      {order.items?.length || 0} item
                      {(order.items?.length || 0) === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
              </Link>
              <div className="flex justify-end gap-2 border-t border-[var(--line)] px-4 py-2">
                <Link
                  href={`/orders/${order.orderId}?edit=1`}
                  className="rounded-md border border-[var(--line)] bg-white px-3 py-1 text-sm hover:bg-gray-50"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => deleteOrder(order)}
                  disabled={deletingId === order.orderId}
                  className="rounded-md border border-red-300 bg-white px-3 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
                >
                  {deletingId === order.orderId ? "Deleting..." : "Delete"}
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

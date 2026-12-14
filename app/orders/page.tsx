"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import { downloadOrderImagesZip } from "@/lib/downloadOrderImages";
import { downloadOrderInvoicesZip } from "@/lib/downloadOrderInvoices";
import { orderItemImageSrc, uniqueOrderImages } from "@/lib/orderImage";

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
  image?: string;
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
  trackingWhatsAppSent?: boolean;
  trackingWhatsAppReason?: string;
  confirmationStatus?: "pending" | "confirmed" | "cancelled";
  confirmationUpdatedAt?: string | null;
  tcsConsignmentNo?: string;
  tcsBookedAt?: string | null;
  runCourierConsignmentNo?: string;
  runCourierBookedAt?: string | null;
  runCourierInvoiceLink?: string;
  addressCheckStatus?: "ok" | "warning" | "bad" | "skipped" | "";
  addressCheckMessage?: string;
  addressCheckReasons?: string[];
  addressCheckSuggestion?: string;
  addressCheckCitySpellingIncorrect?: boolean;
  addressCheckCorrectedCity?: string;
  addressCheckAt?: string | null;
  createdAt?: string;
}

interface RunCourierVendor {
  id: string;
  title: string;
}

function ItemPhotos({ items }: { items?: OrderItem[] }) {
  const photos = (items || [])
    .map((item) => ({
      title: item.title,
      src: orderItemImageSrc(item.image),
    }))
    .filter((item) => item.src);
  if (photos.length === 0) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-2">
      {photos.map((item, index) => (
        <img
          key={`${item.src}-${index}`}
          src={item.src}
          alt={item.title}
          title={item.title}
          className="h-12 w-12 rounded-md border border-[var(--line)] object-cover"
        />
      ))}
    </span>
  );
}

function formatMoney(value: number) {
  return `Rs ${Number(value || 0).toLocaleString("en-PK")}`;
}

function addressCheckBannerClass(status?: string) {
  if (status === "bad") {
    return "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger)]";
  }
  if (status === "warning") {
    return "border-amber-500/50 bg-amber-500/10 text-amber-200";
  }
  if (status === "ok") {
    return "border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]";
  }
  return "border-[var(--line)] bg-[var(--surface-hover)] text-[var(--muted)]";
}

function formatDate(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}


// correctint the del;oyments
function whatsappLabel(order: Order) {
  if (order.whatsappSent) return "WhatsApp sent";
  if (order.whatsappReason === "sending") return "Sending…";
  if (order.whatsappReason === "invalid_phone") return "Invalid phone";
  if (order.whatsappReason && order.whatsappReason !== "not_attempted") {
    return `WA failed: ${order.whatsappReason}`;
  }
  return "WhatsApp pending";
}

function trackingWhatsAppLabel(order: Order) {
  if (order.trackingWhatsAppSent) return "Tracking WhatsApp sent";
  if (order.trackingWhatsAppReason === "sending") {
    return "Tracking WhatsApp sending…";
  }
  if (order.trackingWhatsAppReason === "invalid_phone") {
    return "Tracking WhatsApp: invalid phone";
  }
  if (order.trackingWhatsAppReason === "not_attempted") {
    return "Tracking WhatsApp pending";
  }
  if (
    order.trackingWhatsAppReason &&
    order.trackingWhatsAppReason !== "not_attempted"
  ) {
    return `Tracking WA failed: ${order.trackingWhatsAppReason}`;
  }
  return "";
}

function confirmationLabel(status?: string) {
  if (status === "confirmed") return "Confirmed";
  if (status === "cancelled") return "Cancelled";
  return "Pending";
}

function confirmationClass(status?: string) {
  if (status === "confirmed") return "text-[var(--success)]";
  if (status === "cancelled") return "text-[var(--danger)]";
  return "text-[var(--warn)]";
}

function timestamp(value?: string | null) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function orderTime(order: Order) {
  return timestamp(order.createdAt);
}

function sameCalendarDay(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  const left = new Date(a);
  const right = new Date(b);
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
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

function inDateRange(
  ms: number,
  fromMs: number | null,
  toMs: number | null,
) {
  if (!ms) return false;
  if (fromMs != null && ms < fromMs) return false;
  if (toMs != null && ms > toMs) return false;
  return true;
}

function digitsOnly(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

function orderSearchText(order: Order) {
  const itemBits = (order.items || [])
    .flatMap((item) => [item.title, item.color, item.id != null ? String(item.id) : ""])
    .filter(Boolean);

  return [
    order.orderId,
    order.fullName,
    order.email,
    order.phone,
    order.address,
    order.city,
    order.province,
    order.notes,
    order.tcsConsignmentNo,
    order.runCourierConsignmentNo,
    order.runCourierInvoiceLink,
    order.confirmationStatus,
    ...itemBits,
  ]
    .map((value) => String(value || "").toLowerCase())
    .join(" ");
}

function matchesSearch(order: Order, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;

  if (orderSearchText(order).includes(q)) return true;

  const queryDigits = digitsOnly(q);
  if (queryDigits.length >= 3) {
    const phoneDigits = digitsOnly(order.phone);
    const orderDigits = digitsOnly(order.orderId);
    const tcsDigits = digitsOnly(order.tcsConsignmentNo);
    const runDigits = digitsOnly(order.runCourierConsignmentNo);
    if (
      phoneDigits.includes(queryDigits) ||
      orderDigits.includes(queryDigits) ||
      tcsDigits.includes(queryDigits) ||
      runDigits.includes(queryDigits)
    ) {
      return true;
    }
  }

  return false;
}

function filterOrders(
  orders: Order[],
  confirmationFilter: ConfirmationFilter,
  dateFrom: string,
  dateTo: string,
  search: string,
) {
  const fromMs = dayStartMs(dateFrom);
  const toMs = dayEndMs(dateTo);
  const hasDateFilter = fromMs != null || toMs != null;

  return orders.filter((order) => {
    const status = order.confirmationStatus || "pending";
    if (confirmationFilter !== "all" && status !== confirmationFilter) {
      return false;
    }

    if (!matchesSearch(order, search)) return false;

    if (!hasDateFilter) return true;

    return (
      inDateRange(orderTime(order), fromMs, toMs) ||
      inDateRange(timestamp(order.confirmationUpdatedAt), fromMs, toMs)
    );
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
  const [trackingPending, setTrackingPending] = useState(0);
  const [botConfigured, setBotConfigured] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [confirmationFilter, setConfirmationFilter] =
    useState<ConfirmationFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [runCourierVendors, setRunCourierVendors] = useState<
    RunCourierVendor[]
  >([]);
  const [bulkVendorKey, setBulkVendorKey] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNotice, setBulkNotice] = useState("");
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNotice, setImageNotice] = useState("");
  const [imageError, setImageError] = useState("");
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoiceNotice, setInvoiceNotice] = useState("");
  const [invoiceError, setInvoiceError] = useState("");
  const sendingRef = useRef(false);
  const cancelledRef = useRef(false);

  const filteredOrders = useMemo(
    () => filterOrders(orders, confirmationFilter, dateFrom, dateTo, search),
    [orders, confirmationFilter, dateFrom, dateTo, search],
  );

  const sortedOrders = useMemo(
    () => sortOrders(filteredOrders, sortBy),
    [filteredOrders, sortBy],
  );

  const selectedOrders = useMemo(() => {
    const selected = new Set(selectedIds);
    return sortedOrders.filter((order) => selected.has(order.orderId));
  }, [selectedIds, sortedOrders]);

  const downloadImageCount = useMemo(
    () =>
      uniqueOrderImages(
        selectedOrders.flatMap((order) => order.items || []),
      ).length,
    [selectedOrders],
  );

  const selectedTotal = useMemo(
    () =>
      selectedOrders.reduce((sum, order) => sum + Number(order.total || 0), 0),
    [selectedOrders],
  );

  const bookableOrders = useMemo(
    () => sortedOrders.filter((order) => !order.runCourierConsignmentNo),
    [sortedOrders],
  );

  const allBookableSelected =
    bookableOrders.length > 0 &&
    bookableOrders.every((order) => selectedIds.includes(order.orderId));

  const filtersActive =
    confirmationFilter !== "all" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    Boolean(search.trim());

  const clearFilters = () => {
    setConfirmationFilter("all");
    setDateFrom("");
    setDateTo("");
    setSearch("");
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

    const loadVendors = async () => {
      try {
        const res = await fetch("/api/run-courier/vendors");
        const data = await res.json();
        if (!res.ok) {
          setRunCourierVendors([]);
          return;
        }
        setRunCourierVendors(data.vendors || []);
      } catch (err) {
        console.error(err);
        setRunCourierVendors([]);
      }
    };

    loadVendors();
  }, [isAdmin]);

  useEffect(() => {
    const visible = new Set(sortedOrders.map((order) => order.orderId));
    setSelectedIds((current) => current.filter((id) => visible.has(id)));
  }, [sortedOrders]);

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
        const [statusRes, trackingStatusRes] = await Promise.all([
          fetch("/api/whatsapp/send-next"),
          fetch("/api/whatsapp/send-tracking-next"),
        ]);
        const statusData = await statusRes.json();
        const trackingStatusData = await trackingStatusRes.json();
        setBotConfigured(Boolean(statusData.botConfigured));
        setPending(Number(statusData.pending || 0));
        setTrackingPending(Number(trackingStatusData.pending || 0));

        if (!statusData.botConfigured) {
          setWaStatus(
            "WhatsApp bot env missing in admin (.env.local). Storefront send still works.",
          );
          return;
        }

        while (!cancelledRef.current) {
          setWaStatus("Checking for pending WhatsApp messages…");

          let kind: "confirmation" | "tracking" = "confirmation";
          let data = await (
            await fetch("/api/whatsapp/send-next", { method: "POST" })
          ).json();

          if (data.done || data.reason === "none_pending") {
            setPending(0);
            kind = "tracking";
            data = await (
              await fetch("/api/whatsapp/send-tracking-next", {
                method: "POST",
              })
            ).json();
          }

          const confirmLeft =
            kind === "confirmation" ? Number(data.pending || 0) : 0;
          const trackStatus = await (
            await fetch("/api/whatsapp/send-tracking-next")
          ).json();
          const trackLeft =
            kind === "tracking"
              ? Number(data.pending || 0)
              : Number(trackStatus.pending || 0);

          setPending(confirmLeft);
          setTrackingPending(trackLeft);

          if (data.done || data.reason === "none_pending") {
            setWaStatus(
              "All pending WhatsApp confirmations and tracking messages are done.",
            );
            await loadOrders();
            break;
          }

          const left = confirmLeft + trackLeft;
          if (data.sent) {
            setWaStatus(
              kind === "tracking"
                ? `Tracking sent to ${data.fullName || data.phone} (${data.trackingNo || "CN"}). Waiting before next… (${left} left)`
                : `Confirmation sent to ${data.fullName || data.phone}. Waiting before next… (${left} left)`,
            );
          } else {
            setWaStatus(
              `Skipped/failed ${kind} ${data.orderId || ""} (${data.reason}). Waiting before next… (${left} left)`,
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

  const toggleSelected = (orderId: string, checked: boolean) => {
    setSelectedIds((current) => {
      if (checked) {
        return current.includes(orderId) ? current : [...current, orderId];
      }
      return current.filter((id) => id !== orderId);
    });
  };

  const toggleSelectAllBookable = (checked: boolean) => {
    if (!checked) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds(bookableOrders.map((order) => order.orderId));
  };

  const bulkBookRunCourier = async () => {
    if (bulkBusy) return;

    const [vendorId, ...titleParts] = bulkVendorKey.split("|||");
    const apiVendor = (vendorId || "").trim();
    const apiVendorTitle = titleParts.join("|||").trim() || apiVendor;
    if (!apiVendor) {
      setError("Select a Run Courier vendor before bulk booking.");
      return;
    }

    const orderIds = selectedIds.filter((id) =>
      bookableOrders.some((order) => order.orderId === id),
    );
    if (!orderIds.length) {
      setError("Select at least one order that is not already on Run Courier.");
      return;
    }

    const confirmed = window.confirm(
      `Book ${orderIds.length} order${orderIds.length === 1 ? "" : "s"} on Run Courier (${apiVendorTitle})?`,
    );
    if (!confirmed) return;

    setBulkBusy(true);
    setError("");
    setBulkNotice("");
    try {
      const res = await fetch("/api/orders/run-courier/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderIds, apiVendor, apiVendorTitle }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Bulk booking failed");
        return;
      }
      setBulkNotice(data.message || "Bulk booking finished.");
      setSelectedIds([]);
      await loadOrders();
    } catch (err) {
      console.error(err);
      setError("Could not reach the server");
    } finally {
      setBulkBusy(false);
    }
  };

  const downloadProductImages = async () => {
    if (imageBusy || invoiceBusy) return;
    const orderIds = selectedOrders.map((order) => order.orderId);
    if (!orderIds.length) {
      setImageError("Select at least one order to download images.");
      return;
    }
    if (downloadImageCount < 1) {
      setImageError("No product images found on the selected orders.");
      return;
    }

    setImageBusy(true);
    setImageError("");
    setImageNotice("");
    try {
      const result = await downloadOrderImagesZip(orderIds);
      if (!result.ok) {
        setImageError(result.message);
        return;
      }
      setImageNotice(
        `Downloaded ${result.count} product image${result.count === 1 ? "" : "s"} from ${orderIds.length} selected order${orderIds.length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      console.error(err);
      setImageError("Could not download product images");
    } finally {
      setImageBusy(false);
    }
  };

  const downloadInvoices = async () => {
    if (invoiceBusy || imageBusy) return;
    const orderIds = selectedOrders.map((order) => order.orderId);
    if (!orderIds.length) {
      setInvoiceError("Select at least one order to download invoices.");
      return;
    }

    setInvoiceBusy(true);
    setInvoiceError("");
    setInvoiceNotice("");
    try {
      const result = await downloadOrderInvoicesZip(orderIds);
      if (!result.ok) {
        setInvoiceError(result.message);
        return;
      }
      setInvoiceNotice(
        `Downloaded ${result.count} invoice PDF${result.count === 1 ? "" : "s"} from ${orderIds.length} selected order${orderIds.length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      console.error(err);
      setInvoiceError("Could not download invoice PDFs");
    } finally {
      setInvoiceBusy(false);
    }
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
      setSelectedIds((current) =>
        current.filter((id) => id !== order.orderId),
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
          <p className="text-sm text-[var(--muted)]">{adminEmail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard"
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
          >
            Products
          </Link>
          <Link
            href="/orders"
            className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm text-[var(--accent)]"
          >
            Orders
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
          >
            Log out
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">Orders</h2>
            <p className="text-sm text-[var(--muted)]">
              {fetching
                ? "Loading received orders..."
                : filtersActive
                  ? `Showing ${sortedOrders.length} of ${orders.length} order${orders.length === 1 ? "" : "s"}`
                  : `${orders.length} order${orders.length === 1 ? "" : "s"}`}
            </p>
          </div>
          <Link
            href="/orders/new"
            className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)]"
          >
            Create order
          </Link>
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
          <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm text-[var(--muted)] sm:min-w-[20rem]">
            <span>Search</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name, phone, tracking, order ID, city…"
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--muted)]">
            <span>Confirmation</span>
            <select
              value={confirmationFilter}
              onChange={(event) =>
                setConfirmationFilter(event.target.value as ConfirmationFilter)
              }
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)]"
            >
              {CONFIRMATION_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--muted)]">
            <span>From date</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--muted)]">
            <span>To date</span>
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)]"
            />
          </label>
          <p className="w-full text-xs text-[var(--muted)]">
            Includes the day the order was placed and the day its confirmation
            status changed.
          </p>
          <label className="flex flex-col gap-1 text-sm text-[var(--muted)]">
            <span>Sort by</span>
            <select
              value={sortBy}
              onChange={(event) =>
                setSortBy(event.target.value as SortOption)
              }
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)]"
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
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div
          className={`rounded-xl border px-4 py-3 text-sm shadow-sm ${
            botConfigured
              ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
              : "border-[var(--warn)] bg-[var(--warn-soft)] text-[var(--warn)]"
          }`}
        >
          <p className="font-medium">Auto WhatsApp (one by one)</p>
          <p className="mt-1">{waStatus}</p>
          <p className="mt-1 text-xs opacity-80">
            Confirmation queue: {pending}. Tracking queue: {trackingPending}.
            Delay ~75s+ between messages to reduce ban risk. Tracking numbers
            are sent after courier booking, one order at a time.
          </p>
        </div>

        {error ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        {bulkNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {bulkNotice}
          </p>
        ) : null}

        {imageNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {imageNotice}
          </p>
        ) : null}

        {imageError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {imageError}
          </p>
        ) : null}

        {invoiceNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {invoiceNotice}
          </p>
        ) : null}

        {invoiceError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {invoiceError}
          </p>
        ) : null}

        {sortedOrders.length > 0 ? (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
            {bookableOrders.length > 0 ? (
              <label className="flex items-center gap-2 text-sm text-[var(--ink-soft)]">
                <input
                  type="checkbox"
                  checked={allBookableSelected}
                  onChange={(event) =>
                    toggleSelectAllBookable(event.target.checked)
                  }
                  disabled={bulkBusy || imageBusy || invoiceBusy}
                />
                <span>
                  Select all bookable ({bookableOrders.length})
                </span>
              </label>
            ) : null}
            {bookableOrders.length > 0 ? (
              <label className="flex min-w-[12rem] flex-col gap-1 text-sm text-[var(--muted)]">
                <span>Run Courier vendor</span>
                <select
                  value={bulkVendorKey}
                  disabled={bulkBusy || imageBusy || invoiceBusy}
                  onChange={(event) => setBulkVendorKey(event.target.value)}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--ink)] disabled:opacity-60"
                >
                  <option value="">Select vendor…</option>
                  {runCourierVendors.map((vendor) => {
                    const key = `${vendor.id}|||${vendor.title}`;
                    return (
                      <option key={key} value={key}>
                        {vendor.title}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}
            {bookableOrders.length > 0 ? (
              <button
                type="button"
                onClick={bulkBookRunCourier}
                disabled={
                  bulkBusy ||
                  imageBusy ||
                  invoiceBusy ||
                  !selectedIds.length ||
                  !bulkVendorKey
                }
                className="rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-1.5 text-sm font-medium text-[var(--accent)] transition hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {bulkBusy
                  ? "Booking selected…"
                  : `Book selected on Run Courier (${selectedIds.length})`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={downloadProductImages}
              disabled={
                imageBusy ||
                invoiceBusy ||
                bulkBusy ||
                !selectedIds.length ||
                downloadImageCount < 1
              }
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-1.5 text-sm font-medium hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {imageBusy
                ? "Preparing images…"
                : `Download images (${downloadImageCount})`}
            </button>
            <button
              type="button"
              onClick={downloadInvoices}
              disabled={
                invoiceBusy || imageBusy || bulkBusy || !selectedIds.length
              }
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-1.5 text-sm font-medium hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {invoiceBusy
                ? "Preparing invoices…"
                : `Download invoices PDF (${selectedIds.length})`}
            </button>
            {selectedIds.length > 0 ? (
              <div className="ml-auto text-right">
                <p className="text-xs text-[var(--muted)]">
                  Selected total ({selectedIds.length} order
                  {selectedIds.length === 1 ? "" : "s"})
                </p>
                <p className="text-base font-semibold">
                  {formatMoney(selectedTotal)}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {!fetching && !error && orders.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)] shadow-sm">
            No orders yet.
          </div>
        ) : null}

        {!fetching && !error && orders.length > 0 && sortedOrders.length === 0 ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)] shadow-sm">
            No orders match these filters.
          </div>
        ) : null}

        <div className="space-y-3">
          {sortedOrders.map((order) => (
            <article
              key={order.orderId}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface)] shadow-sm"
            >
              <div className="flex items-start gap-3 p-4">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selectedIds.includes(order.orderId)}
                  disabled={bulkBusy || imageBusy || invoiceBusy}
                  title={
                    order.runCourierConsignmentNo
                      ? "Select for invoice / image download"
                      : "Select for booking, invoices, or images"
                  }
                  onChange={(event) =>
                    toggleSelected(order.orderId, event.target.checked)
                  }
                />
                <Link
                  href={`/orders/${order.orderId}`}
                  className="min-w-0 flex-1 transition hover:opacity-90"
                >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold">{order.fullName}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {order.phone}
                      {order.city ? ` · ${order.city}` : ""}
                      {order.province ? `, ${order.province}` : ""}
                    </p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {order.orderId}
                    </p>
                    <ItemPhotos items={order.items} />
                    {order.addressCheckStatus === "warning" ||
                    order.addressCheckStatus === "bad" ? (
                      <p
                        className={`rounded-md border px-2.5 py-1 text-xs ${addressCheckBannerClass(
                          order.addressCheckStatus,
                        )}`}
                      >
                        Address {order.addressCheckStatus}:{" "}
                        {order.addressCheckCitySpellingIncorrect
                          ? `City spelling is incorrect${
                              order.addressCheckCorrectedCity
                                ? ` — use "${order.addressCheckCorrectedCity}"`
                                : ""
                            }. `
                          : ""}
                        {order.addressCheckMessage ||
                          "Review before sending to courier."}
                      </p>
                    ) : null}
                    <p
                      className={`text-xs font-medium ${confirmationClass(order.confirmationStatus)}`}
                    >
                      Confirmation: {confirmationLabel(order.confirmationStatus)}
                      {order.confirmationUpdatedAt &&
                      !sameCalendarDay(
                        order.confirmationUpdatedAt,
                        order.createdAt,
                      )
                        ? ` · ${formatDate(order.confirmationUpdatedAt)}`
                        : ""}
                    </p>
                    <p
                      className={`text-xs font-medium ${
                        order.whatsappSent ? "text-[var(--success)]" : "text-[var(--warn)]"
                      }`}
                    >
                      {whatsappLabel(order)}
                    </p>
                    {trackingWhatsAppLabel(order) ? (
                      <p
                        className={`text-xs font-medium ${
                          order.trackingWhatsAppSent
                            ? "text-[var(--success)]"
                            : "text-[var(--warn)]"
                        }`}
                      >
                        {trackingWhatsAppLabel(order)}
                      </p>
                    ) : null}
                    {order.tcsConsignmentNo ? (
                      <p className="text-xs font-medium text-[var(--success)]">
                        TCS CN {order.tcsConsignmentNo}
                      </p>
                    ) : null}
                    {order.runCourierConsignmentNo ? (
                      <p className="text-xs font-medium text-[var(--success)]">
                        Run Courier CN {order.runCourierConsignmentNo}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatMoney(order.total)}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {formatDate(order.createdAt)}
                    </p>
                    {order.runCourierBookedAt || order.tcsBookedAt ? (
                      <p className="text-xs text-[var(--muted)]">
                        Courier {formatDate(order.runCourierBookedAt || order.tcsBookedAt || undefined)}
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {order.items?.length || 0} item
                      {(order.items?.length || 0) === 1 ? "" : "s"}
                    </p>
                  </div>
                </div>
                </Link>
              </div>
              <div className="flex justify-end gap-2 border-t border-[var(--line)] px-4 py-2">
                {order.runCourierInvoiceLink ? (
                  <a
                    href={order.runCourierInvoiceLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-sm hover:bg-[var(--surface-hover)]"
                  >
                    Invoice
                  </a>
                ) : null}
                <Link
                  href={`/orders/${order.orderId}?edit=1`}
                  className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-sm hover:bg-[var(--surface-hover)]"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => deleteOrder(order)}
                  disabled={deletingId === order.orderId}
                  className="rounded-md border border-[var(--danger)] bg-[var(--surface)] px-3 py-1 text-sm text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-60"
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

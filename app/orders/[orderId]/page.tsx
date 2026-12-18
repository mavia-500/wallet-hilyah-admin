"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import AdminNav from "@/components/AdminNav";
import { orderItemImageSrc } from "@/lib/orderImage";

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
  whatsappMessage?: string;
  whatsappSentAt?: string | null;
  whatsappAttempts?: number;
  whatsappReply?: string;
  whatsappRepliedAt?: string | null;
  trackingWhatsAppSent?: boolean;
  trackingWhatsAppReason?: string;
  trackingWhatsAppMessage?: string;
  trackingWhatsAppSentAt?: string | null;
  trackingWhatsAppAttempts?: number;
  confirmationStatus?: "pending" | "confirmed" | "cancelled";
  confirmationUpdatedAt?: string | null;
  sentToVendor?: boolean;
  sentToVendorAt?: string | null;
  packed?: boolean;
  packedAt?: string | null;
  manualCourierSent?: boolean;
  manualCourierAt?: string | null;
  manualCourierCn?: string;
  manualCourierNote?: string;
  tcsConsignmentNo?: string;
  tcsBookedAt?: string | null;
  tcsStatus?: string;
  tcsMessage?: string;
  runCourierConsignmentNo?: string;
  runCourierBookedAt?: string | null;
  runCourierStatus?: string;
  runCourierMessage?: string;
  runCourierInvoiceLink?: string;
  runCourierPortalOrderId?: string;
  runCourierVendor?: string;
  runCourierVendorTitle?: string;
  addressCheckStatus?: "ok" | "warning" | "bad" | "skipped" | "";
  addressCheckMessage?: string;
  addressCheckReasons?: string[];
  addressCheckSuggestion?: string;
  addressCheckCitySpellingIncorrect?: boolean;
  addressCheckCorrectedCity?: string;
  addressCheckAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface RunCourierVendor {
  id: string;
  title: string;
}

type ConfirmationStatus = "pending" | "confirmed" | "cancelled";
type VendorStatus = "sent" | "not_sent";
type PackedStatus = "packed" | "not_packed";

const CONFIRMATION_OPTIONS: {
  value: ConfirmationStatus;
  label: string;
}[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "cancelled", label: "Cancelled" },
];

const VENDOR_OPTIONS: { value: VendorStatus; label: string }[] = [
  { value: "not_sent", label: "Not sent to vendor" },
  { value: "sent", label: "Sent to vendor" },
];

const PACKED_OPTIONS: { value: PackedStatus; label: string }[] = [
  { value: "not_packed", label: "Not packed" },
  { value: "packed", label: "Packed" },
];

function confirmationClass(status?: string) {
  if (status === "confirmed") return "text-[var(--success)]";
  if (status === "cancelled") return "text-[var(--danger)]";
  return "text-[var(--warn)]";
}

function formatMoney(value: number) {
  return `Rs ${Number(value || 0).toLocaleString("en-PK")}`;
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

interface DraftItem {
  id?: number | string;
  title: string;
  image?: string;
  color: string;
  qty: string;
  unit: string;
}

interface OrderDraft {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  province: string;
  city: string;
  notes: string;
  items: DraftItem[];
  delivery: string;
}

const fieldClass =
  "w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2 text-sm";

function ItemPhoto({ image, title }: { image?: string; title: string }) {
  const src = orderItemImageSrc(image);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={title}
      className="h-12 w-12 shrink-0 rounded-md border border-[var(--line)] object-cover"
    />
  );
}

function toDraft(order: Order): OrderDraft {
  return {
    fullName: order.fullName || "",
    email: order.email || "",
    phone: order.phone || "",
    address: order.address || "",
    province: order.province || "",
    city: order.city || "",
    notes: order.notes || "",
    delivery: String(order.delivery ?? 0),
    items: (order.items || []).map((item) => ({
      id: item.id,
      title: item.title || "",
      image: item.image || "",
      color: item.color || "",
      qty: String(item.qty ?? 1),
      unit: String(item.unit ?? 0),
    })),
  };
}

function draftTotals(draft: OrderDraft) {
  const items = draft.items.map((item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const unit = Math.max(0, Number(item.unit) || 0);
    return qty * unit;
  });
  const subtotal = items.reduce((sum, line) => sum + line, 0);
  const delivery = Math.max(0, Number(draft.delivery) || 0);
  return { lines: items, subtotal, delivery, total: subtotal + delivery };
}

export default function OrderDetailPage() {
  const router = useRouter();
  const params = useParams();
  const orderId = String(params.orderId || "");

  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [tcsBusy, setTcsBusy] = useState(false);
  const [tcsNotice, setTcsNotice] = useState("");
  const [tcsError, setTcsError] = useState("");
  const [runCourierBusy, setRunCourierBusy] = useState(false);
  const [runCourierNotice, setRunCourierNotice] = useState("");
  const [runCourierError, setRunCourierError] = useState("");
  const [runCourierVendors, setRunCourierVendors] = useState<
    RunCourierVendor[]
  >([]);
  const [runCourierVendorKey, setRunCourierVendorKey] = useState("");
  const [waBusy, setWaBusy] = useState(false);
  const [waNotice, setWaNotice] = useState("");
  const [waError, setWaError] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [vendorBusy, setVendorBusy] = useState(false);
  const [packedBusy, setPackedBusy] = useState(false);
  const [manualCourierBusy, setManualCourierBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [addressCheckBusy, setAddressCheckBusy] = useState(false);
  const openedEditor = useRef(false);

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

  useEffect(() => {
    if (!isAdmin || !orderId) return;

    const loadOrder = async () => {
      setFetching(true);
      setError("");
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.message || "Failed to load order");
          setOrder(null);
          return;
        }
        setOrder(data.order);
      } catch (err) {
        console.error(err);
        setError("Could not reach the server");
        setOrder(null);
      } finally {
        setFetching(false);
      }
    };

    loadOrder();
  }, [isAdmin, orderId]);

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
    if (!order || openedEditor.current) return;
    const edit = new URLSearchParams(window.location.search).get("edit");
    if (edit === "1") {
      openedEditor.current = true;
      setDraft(toDraft(order));
      setEditing(true);
    }
  }, [order]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    router.push("/");
  };

  const sendToTcs = async () => {
    if (!order || tcsBusy || order.tcsConsignmentNo) return;
    const confirmed = window.confirm(
      `Send ${order.fullName}'s order to TCS as COD ${formatMoney(order.total)}?`,
    );
    if (!confirmed) return;

    setTcsBusy(true);
    setTcsError("");
    setTcsNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/tcs`,
        { method: "POST" },
      );
      const data = await res.json();
      if (!res.ok) {
        setTcsError(data.message || "TCS booking failed");
        return;
      }
      if (data.order) setOrder(data.order);
      setTcsNotice(data.message || `Sent to TCS. CN ${data.consignmentNo}`);
    } catch (err) {
      console.error(err);
      setTcsError("Could not reach the server");
    } finally {
      setTcsBusy(false);
    }
  };

  const sendToRunCourier = async () => {
    if (!order || runCourierBusy || order.runCourierConsignmentNo) return;

    const [vendorId, ...titleParts] = runCourierVendorKey.split("|||");
    const apiVendor = (vendorId || "").trim();
    const apiVendorTitle = titleParts.join("|||").trim() || apiVendor;
    if (!apiVendor) {
      setRunCourierError("Select a Run Courier vendor before booking.");
      return;
    }

    const confirmed = window.confirm(
      `Send ${order.fullName}'s order to Run Courier (${apiVendorTitle}) as COD ${formatMoney(order.total)}?`,
    );
    if (!confirmed) return;

    setRunCourierBusy(true);
    setRunCourierError("");
    setRunCourierNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/run-courier`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ apiVendor, apiVendorTitle }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setRunCourierError(data.message || "Run Courier booking failed");
        return;
      }
      if (data.order) setOrder(data.order);
      setRunCourierNotice(
        data.message || `Sent to Run Courier. CN ${data.consignmentNo}`,
      );
    } catch (err) {
      console.error(err);
      setRunCourierError("Could not reach the server");
    } finally {
      setRunCourierBusy(false);
    }
  };

  const sendWhatsAppConfirmation = async () => {
    if (!order || waBusy) return;

    const again = order.whatsappSent ? " again" : "";
    const confirmed = window.confirm(
      `Send WhatsApp confirmation${again} to ${order.fullName} (${order.phone})?`,
    );
    if (!confirmed) return;

    setWaBusy(true);
    setWaError("");
    setWaNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/whatsapp`,
        { method: "POST" },
      );
      const data = await res.json();
      if (data.order) setOrder(data.order);
      if (!res.ok) {
        setWaError(data.message || "WhatsApp send failed");
        return;
      }
      setWaNotice(data.message || "WhatsApp confirmation sent.");
    } catch (err) {
      console.error(err);
      setWaError("Could not reach the server");
    } finally {
      setWaBusy(false);
    }
  };

  const recheckAddress = async () => {
    if (!order || addressCheckBusy) return;
    setAddressCheckBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/address-check`,
        { method: "POST" },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Address check failed");
        return;
      }
      if (data.order) setOrder(data.order);
      setNotice(data.message || "Address checked.");
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setAddressCheckBusy(false);
    }
  };

  const updateConfirmationStatus = async (status: ConfirmationStatus) => {
    if (!order || confirmBusy) return;
    if ((order.confirmationStatus || "pending") === status) return;

    setConfirmBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/confirmation`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmationStatus: status }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to update confirmation status");
        return;
      }
      if (data.order) setOrder(data.order);
      setNotice(data.message || `Confirmation set to ${status}.`);
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setConfirmBusy(false);
    }
  };

  const updateVendorStatus = async (status: VendorStatus) => {
    if (!order || vendorBusy || packedBusy) return;
    const sentToVendor = status === "sent";
    if (Boolean(order.sentToVendor) === sentToVendor) return;

    setVendorBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/vendor`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sentToVendor }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to update vendor status");
        return;
      }
      if (data.order) setOrder(data.order);
      setNotice(
        data.message ||
          (sentToVendor
            ? "Marked as sent to vendor."
            : "Marked as not sent to vendor."),
      );
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setVendorBusy(false);
    }
  };

  const updateManualCourierStatus = async (next: "sent" | "not_sent") => {
    if (!order || manualCourierBusy) return;
    if (order.runCourierConsignmentNo || order.tcsConsignmentNo) return;

    const manualCourierSent = next === "sent";
    if (Boolean(order.manualCourierSent) === manualCourierSent) return;

    let manualCourierCn = order.manualCourierCn || "";
    let manualCourierNote = order.manualCourierNote || "";
    if (manualCourierSent) {
      const cn = window.prompt(
        "Optional tracking / CN number (leave blank if none):",
        manualCourierCn,
      );
      if (cn === null) return;
      manualCourierCn = cn.trim();
      const note = window.prompt(
        "Optional note (e.g. courier name):",
        manualCourierNote,
      );
      if (note === null) return;
      manualCourierNote = note.trim();
    } else if (
      !window.confirm(
        "Remove manual courier mark? This order will move back to Not sent.",
      )
    ) {
      return;
    }

    setManualCourierBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/manual-courier`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            manualCourierSent,
            manualCourierCn,
            manualCourierNote,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to update courier status");
        return;
      }
      if (data.order) setOrder(data.order);
      setNotice(
        data.message ||
          (manualCourierSent
            ? "Marked as manually sent to courier."
            : "Removed manual courier mark."),
      );
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setManualCourierBusy(false);
    }
  };

  const updatePackedStatus = async (status: PackedStatus) => {
    if (!order || packedBusy || vendorBusy) return;
    const hasCourier = Boolean(
      order.runCourierConsignmentNo ||
        order.tcsConsignmentNo ||
        order.manualCourierSent,
    );
    if (!hasCourier) return;
    const packed = status === "packed";
    if (Boolean(order.packed) === packed) return;

    setPackedBusy(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}/packed`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ packed }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to update packed status");
        return;
      }
      if (data.order) setOrder(data.order);
      setNotice(
        data.message ||
          (packed ? "Marked as packed." : "Marked as not packed."),
      );
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setPackedBusy(false);
    }
  };

  const beginEdit = () => {
    if (!order) return;
    setNotice("");
    setActionError("");
    setDraft(toDraft(order));
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft(null);
    setActionError("");
  };

  const updateDraft = (field: keyof Omit<OrderDraft, "items">, value: string) => {
    setDraft((current) => (current ? { ...current, [field]: value } : current));
  };

  const updateItem = (
    index: number,
    field: keyof DraftItem,
    value: string,
  ) => {
    setDraft((current) => {
      if (!current) return current;
      const items = current.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      );
      return { ...current, items };
    });
  };

  const addItem = () => {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        items: [
          ...current.items,
          { title: "", color: "", qty: "1", unit: "0" },
        ],
      };
    });
  };

  const removeItem = (index: number) => {
    setDraft((current) => {
      if (!current || current.items.length <= 1) return current;
      return {
        ...current,
        items: current.items.filter((_, itemIndex) => itemIndex !== index),
      };
    });
  };

  const saveOrder = async () => {
    if (!order || !draft || saving) return;

    const fullName = draft.fullName.trim();
    const phone = draft.phone.trim();
    const address = draft.address.trim();
    const email = draft.email.trim();

    if (!fullName || !phone || !address) {
      setActionError("Name, phone, and address are required");
      return;
    }
    if (email && !email.includes("@")) {
      setActionError("Enter a valid email or leave it blank");
      return;
    }
    if (
      draft.items.some(
        (item) =>
          !item.title.trim() ||
          !Number.isFinite(Number(item.qty)) ||
          Number(item.qty) < 1 ||
          !Number.isFinite(Number(item.unit)) ||
          Number(item.unit) < 0,
      )
    ) {
      setActionError(
        "Each item needs a name, a quantity of at least 1, and a price of 0 or more",
      );
      return;
    }
    if (!Number.isFinite(Number(draft.delivery)) || Number(draft.delivery) < 0) {
      setActionError("Delivery must be 0 or more");
      return;
    }

    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName,
            email,
            phone,
            address,
            province: draft.province.trim(),
            city: draft.city.trim(),
            notes: draft.notes.trim(),
            delivery: Number(draft.delivery),
            items: draft.items.map((item) => ({
              id: item.id,
              title: item.title.trim(),
              image: item.image || "",
              color: item.color.trim(),
              qty: Number(item.qty),
              unit: Number(item.unit),
            })),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to update order");
        return;
      }
      if (data.order) setOrder(data.order);
      setEditing(false);
      setDraft(null);
      setNotice(data.message || "Order updated");
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setSaving(false);
    }
  };

  const deleteOrder = async () => {
    if (!order || deleting) return;

    const courierNotes = [
      order.tcsConsignmentNo
        ? `TCS (CN ${order.tcsConsignmentNo})`
        : "",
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

    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderId)}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        setActionError(data.message || "Failed to delete order");
        return;
      }
      router.push("/orders");
    } catch (err) {
      console.error(err);
      setActionError("Could not reach the server");
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading order...
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen p-6">
      <AdminNav
        email={adminEmail}
        active="orders"
        onLogout={handleLogout}
      />

      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/orders"
              className="text-sm text-[var(--accent)] hover:underline"
            >
              ← Back to orders
            </Link>
            <h2 className="mt-2 text-xl font-bold">Order details</h2>
            <p className="break-all text-sm text-[var(--muted)]">{orderId}</p>
          </div>
          {order ? (
            <div className="flex flex-wrap items-center gap-2">
              {editing ? (
                <>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    disabled={saving}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-hover)] disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={saveOrder}
                    disabled={saving}
                    className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save changes"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={beginEdit}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-hover)]"
                >
                  Edit
                </button>
              )}
              <button
                type="button"
                onClick={deleteOrder}
                disabled={deleting || saving}
                className="rounded-lg border border-[var(--danger)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:opacity-60"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
              <button
                type="button"
                onClick={sendWhatsAppConfirmation}
                disabled={waBusy || editing}
                className="rounded-lg border border-[var(--success)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--success)] transition hover:bg-[var(--success-soft)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {waBusy
                  ? "Sending WhatsApp..."
                  : order.whatsappSent
                    ? "Resend WhatsApp"
                    : "Send WhatsApp"}
              </button>
              <button
                type="button"
                onClick={sendToTcs}
                disabled={tcsBusy || Boolean(order.tcsConsignmentNo) || editing}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {order.tcsConsignmentNo
                  ? `Sent to TCS · CN ${order.tcsConsignmentNo}`
                  : tcsBusy
                    ? "Sending to TCS..."
                    : "Send to TCS"}
              </button>
              {!order.runCourierConsignmentNo ? (
                <label className="flex min-w-[12rem] items-center gap-2 text-sm">
                  <span className="whitespace-nowrap text-[var(--muted)]">Vendor</span>
                  <select
                    value={runCourierVendorKey}
                    disabled={runCourierBusy || editing}
                    onChange={(event) =>
                      setRunCourierVendorKey(event.target.value)
                    }
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2 text-sm disabled:opacity-60"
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
              <button
                type="button"
                onClick={sendToRunCourier}
                disabled={
                  runCourierBusy ||
                  Boolean(order.runCourierConsignmentNo) ||
                  editing ||
                  (!order.runCourierConsignmentNo && !runCourierVendorKey)
                }
                className="rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--accent)] transition hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {order.runCourierConsignmentNo
                  ? `Sent to Run Courier · CN ${order.runCourierConsignmentNo}`
                  : runCourierBusy
                    ? "Sending to Run Courier..."
                    : "Send to Run Courier"}
              </button>
              {order.runCourierInvoiceLink ? (
                <a
                  href={order.runCourierInvoiceLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] transition hover:bg-[var(--surface-hover)]"
                >
                  Open Run Courier invoice
                </a>
              ) : null}
              {!order.runCourierConsignmentNo && !order.tcsConsignmentNo ? (
                order.manualCourierSent ? (
                  <button
                    type="button"
                    onClick={() => updateManualCourierStatus("not_sent")}
                    disabled={manualCourierBusy || editing}
                    className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-hover)] disabled:opacity-60"
                  >
                    {manualCourierBusy
                      ? "Saving…"
                      : "Undo manual courier"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateManualCourierStatus("sent")}
                    disabled={manualCourierBusy || editing}
                    className="rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-60"
                  >
                    {manualCourierBusy
                      ? "Saving…"
                      : "Mark sent to courier"}
                  </button>
                )
              ) : null}
            </div>
          ) : null}
        </div>

        {order ? (
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 shadow-sm">
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-[12rem] flex-1 text-sm">
                <span className="mb-1 block font-medium text-[var(--ink-soft)]">
                  Confirmation status
                </span>
                <select
                  value={order.confirmationStatus || "pending"}
                  disabled={confirmBusy || vendorBusy || packedBusy || editing}
                  onChange={(event) =>
                    updateConfirmationStatus(
                      event.target.value as ConfirmationStatus,
                    )
                  }
                  className={`w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-medium ${confirmationClass(order.confirmationStatus)} disabled:opacity-60`}
                >
                  {CONFIRMATION_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-[12rem] flex-1 text-sm">
                <span className="mb-1 block font-medium text-[var(--ink-soft)]">
                  Vendor
                </span>
                <select
                  value={order.sentToVendor ? "sent" : "not_sent"}
                  disabled={vendorBusy || packedBusy || editing}
                  onChange={(event) =>
                    updateVendorStatus(event.target.value as VendorStatus)
                  }
                  className={`w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-medium disabled:opacity-60 ${
                    order.sentToVendor
                      ? "text-[var(--success)]"
                      : "text-[var(--warn)]"
                  }`}
                >
                  {VENDOR_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              {order.runCourierConsignmentNo ||
              order.tcsConsignmentNo ||
              order.manualCourierSent ? (
                <label className="min-w-[12rem] flex-1 text-sm">
                  <span className="mb-1 block font-medium text-[var(--ink-soft)]">
                    Packed
                  </span>
                  <select
                    value={order.packed ? "packed" : "not_packed"}
                    disabled={packedBusy || vendorBusy || editing}
                    onChange={(event) =>
                      updatePackedStatus(event.target.value as PackedStatus)
                    }
                    className={`w-full rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm font-medium disabled:opacity-60 ${
                      order.packed
                        ? "text-[var(--success)]"
                        : "text-[var(--warn)]"
                    }`}
                  >
                    {PACKED_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <p className="pb-2 text-xs text-[var(--muted)]">
                {confirmBusy || vendorBusy || packedBusy
                  ? "Saving…"
                  : order.packedAt
                    ? `Packed updated ${formatDate(order.packedAt)}`
                    : order.sentToVendorAt
                      ? `Vendor updated ${formatDate(order.sentToVendorAt)}`
                      : order.confirmationUpdatedAt
                        ? `Confirmation updated ${formatDate(order.confirmationUpdatedAt)}`
                        : "Set after customer replies on WhatsApp"}
              </p>
            </div>
            {order.whatsappReply ? (
              <div className="mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm">
                <p className="text-xs font-medium text-[var(--muted)]">
                  First WhatsApp reply
                  {order.whatsappRepliedAt
                    ? ` · ${formatDate(order.whatsappRepliedAt)}`
                    : ""}
                </p>
                <p className="mt-1 font-medium text-[var(--ink)]">
                  {order.whatsappReply}
                </p>
              </div>
            ) : order.whatsappSent ? (
              <p className="mt-3 text-xs text-[var(--warn)]">
                Waiting for customer&apos;s first reply after confirmation…
              </p>
            ) : null}
          </section>
        ) : null}

        {notice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {notice}
          </p>
        ) : null}
        {actionError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {actionError}
          </p>
        ) : null}

        {waNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {waNotice}
          </p>
        ) : null}
        {waError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {waError}
          </p>
        ) : null}

        {tcsNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {tcsNotice}
          </p>
        ) : null}
        {tcsError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {tcsError}
          </p>
        ) : null}

        {runCourierNotice ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm text-[var(--success)]">
            {runCourierNotice}
          </p>
        ) : null}
        {runCourierError ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {runCourierError}
          </p>
        ) : null}

        {fetching ? (
          <p className="text-sm text-[var(--muted)]">Loading order details...</p>
        ) : null}

        {error ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}


{/* ////orders edits */}
        {order && editing && draft ? (
          <>
            {order.tcsConsignmentNo ? (
              <p className="rounded-md border border-[var(--warn)] bg-[var(--warn-soft)] px-4 py-2 text-sm text-[var(--warn)]">
                This order was already sent to TCS (CN {order.tcsConsignmentNo}).
                Saving changes here does not update the TCS booking.
              </p>
            ) : null}
            {order.runCourierConsignmentNo ? (
              <p className="rounded-md border border-[var(--warn)] bg-[var(--warn-soft)] px-4 py-2 text-sm text-[var(--warn)]">
                This order was already sent to Run Courier (CN{" "}
                {order.runCourierConsignmentNo}). Saving changes here does not
                update the Run Courier booking.
              </p>
            ) : null}
            <div className="grid gap-4 md:grid-cols-2">
              <section className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Customer
                </h3>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Name</span>
                  <input
                    className={fieldClass}
                    value={draft.fullName}
                    onChange={(event) =>
                      updateDraft("fullName", event.target.value)
                    }
                    required
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Phone</span>
                  <input
                    className={fieldClass}
                    value={draft.phone}
                    onChange={(event) =>
                      updateDraft("phone", event.target.value)
                    }
                    required
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Email</span>
                  <input
                    type="email"
                    className={fieldClass}
                    value={draft.email}
                    onChange={(event) =>
                      updateDraft("email", event.target.value)
                    }
                  />
                </label>
              </section>

              <section className="space-y-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Delivery
                </h3>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Address</span>
                  <textarea
                    className={`${fieldClass} min-h-20`}
                    value={draft.address}
                    onChange={(event) =>
                      updateDraft("address", event.target.value)
                    }
                    required
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">City</span>
                  <input
                    className={fieldClass}
                    value={draft.city}
                    onChange={(event) => updateDraft("city", event.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Province</span>
                  <input
                    className={fieldClass}
                    value={draft.province}
                    onChange={(event) =>
                      updateDraft("province", event.target.value)
                    }
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Notes</span>
                  <textarea
                    className={`${fieldClass} min-h-16`}
                    value={draft.notes}
                    onChange={(event) =>
                      updateDraft("notes", event.target.value)
                    }
                  />
                </label>
              </section>
            </div>

            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Items
                </h3>
                <button
                  type="button"
                  onClick={addItem}
                  className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-sm hover:bg-[var(--surface-hover)]"
                >
                  Add item
                </button>
              </div>
              <div className="space-y-3">
                {draft.items.map((item, index) => (
                  <div
                    key={`${item.id ?? "new"}-${index}`}
                    className="grid gap-2 rounded-lg border border-[var(--line)] p-3 md:grid-cols-[1.4fr_1fr_90px_120px_auto]"
                  >
                    <label className="block text-sm">
                      <span className="mb-1 block text-[var(--muted)]">Product</span>
                      <span className="flex items-center gap-2">
                        <ItemPhoto image={item.image} title={item.title} />
                        <input
                          className={`${fieldClass} min-w-0 flex-1`}
                          value={item.title}
                          onChange={(event) =>
                            updateItem(index, "title", event.target.value)
                          }
                        />
                      </span>
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-[var(--muted)]">Color</span>
                      <input
                        className={fieldClass}
                        value={item.color}
                        onChange={(event) =>
                          updateItem(index, "color", event.target.value)
                        }
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-[var(--muted)]">Qty</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        className={fieldClass}
                        value={item.qty}
                        onChange={(event) =>
                          updateItem(index, "qty", event.target.value)
                        }
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block text-[var(--muted)]">Unit price</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        className={fieldClass}
                        value={item.unit}
                        onChange={(event) =>
                          updateItem(index, "unit", event.target.value)
                        }
                      />
                    </label>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => removeItem(index)}
                        disabled={draft.items.length <= 1}
                        className="h-10 rounded-lg border border-[var(--danger)] px-3 text-sm text-[var(--danger)] hover:bg-[var(--danger-soft)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                    <p className="text-sm text-[var(--muted)] md:col-span-5">
                      Line total {formatMoney(draftTotals(draft).lines[index] || 0)}
                    </p>
                  </div>
                ))}
              </div>

              <label className="mt-4 block max-w-xs text-sm">
                <span className="mb-1 block text-[var(--muted)]">Delivery</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  className={fieldClass}
                  value={draft.delivery}
                  onChange={(event) =>
                    updateDraft("delivery", event.target.value)
                  }
                />
              </label>

              <div className="mt-4 space-y-1 border-t border-[var(--line)] pt-4 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--muted)]">Subtotal</span>
                  <span>{formatMoney(draftTotals(draft).subtotal)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--muted)]">Delivery</span>
                  <span>{formatMoney(draftTotals(draft).delivery)}</span>
                </div>
                <div className="flex justify-between gap-4 text-base font-semibold">
                  <span>Grand total</span>
                  <span>{formatMoney(draftTotals(draft).total)}</span>
                </div>
              </div>
            </section>
          </>
        ) : null}

        {order && !(editing && draft) ? (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                  Customer
                </h3>
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-[var(--muted)]">Name</dt>
                    <dd className="font-medium">{order.fullName}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Phone</dt>
                    <dd className="font-medium">
                      <a
                        href={`tel:${order.phone}`}
                        className="text-[var(--accent)] hover:underline"
                      >
                        {order.phone}
                      </a>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Email</dt>
                    <dd className="font-medium">
                      {order.email ? (
                        <a
                          href={`mailto:${order.email}`}
                          className="text-[var(--accent)] hover:underline"
                        >
                          {order.email}
                        </a>
                      ) : (
                        "Not provided"
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                    Delivery
                  </h3>
                  <button
                    type="button"
                    onClick={recheckAddress}
                    disabled={addressCheckBusy}
                    className="rounded-md border border-[var(--line)] px-2.5 py-1 text-xs hover:bg-[var(--surface-hover)] disabled:opacity-60"
                  >
                    {addressCheckBusy ? "Checking…" : "Recheck address"}
                  </button>
                </div>
                {order.addressCheckStatus ? (
                  <div
                    className={`mb-3 rounded-md border px-3 py-2 text-sm ${addressCheckBannerClass(
                      order.addressCheckStatus,
                    )}`}
                  >
                    <p className="font-medium">
                      Address {order.addressCheckStatus}
                      {order.addressCheckMessage
                        ? `: ${order.addressCheckMessage}`
                        : ""}
                    </p>
                    {order.addressCheckCitySpellingIncorrect ? (
                      <p className="mt-1 text-xs font-medium opacity-95">
                        City spelling is incorrect
                        {order.addressCheckCorrectedCity
                          ? ` — correct spelling: ${order.addressCheckCorrectedCity}`
                          : ""}
                      </p>
                    ) : null}
                    {order.addressCheckReasons?.length ? (
                      <ul className="mt-1 list-disc pl-4 text-xs opacity-90">
                        {order.addressCheckReasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    ) : null}
                    {order.addressCheckSuggestion ? (
                      <p className="mt-2 text-xs opacity-90">
                        Suggestion: {order.addressCheckSuggestion}
                      </p>
                    ) : null}
                    <p className="mt-2 text-xs opacity-80">
                      Warning only — courier booking is not blocked.
                    </p>
                  </div>
                ) : null}
                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-[var(--muted)]">Address</dt>
                    <dd className="font-medium whitespace-pre-wrap">
                      {order.address}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">City</dt>
                    <dd className="font-medium">{order.city || "Not provided"}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Province</dt>
                    <dd className="font-medium">
                      {order.province || "Not provided"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--muted)]">Notes</dt>
                    <dd className="font-medium whitespace-pre-wrap">
                      {order.notes?.trim() ? order.notes : "—"}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                Items
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--line)] text-[var(--muted)]">
                      <th className="pb-2 pr-3 font-medium">Product</th>
                      <th className="pb-2 pr-3 font-medium">Color</th>
                      <th className="pb-2 pr-3 font-medium">Qty</th>
                      <th className="pb-2 pr-3 font-medium">Unit</th>
                      <th className="pb-2 font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(order.items || []).map((item, index) => (
                      <tr
                        key={`${item.id ?? item.title}-${index}`}
                        className="border-b border-[var(--line)] last:border-0"
                      >
                        <td className="py-3 pr-3 font-medium">
                          <span className="flex items-center gap-3">
                            <ItemPhoto image={item.image} title={item.title} />
                            <span>{item.title}</span>
                          </span>
                        </td>
                        <td className="py-3 pr-3">{item.color || "—"}</td>
                        <td className="py-3 pr-3">{item.qty}</td>
                        <td className="py-3 pr-3">{formatMoney(item.unit)}</td>
                        <td className="py-3">{formatMoney(item.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 space-y-1 border-t border-[var(--line)] pt-4 text-sm">
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--muted)]">Subtotal</span>
                  <span>{formatMoney(order.subtotal)}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--muted)]">Delivery</span>
                  <span>{formatMoney(order.delivery)}</span>
                </div>
                <div className="flex justify-between gap-4 text-base font-semibold">
                  <span>Grand total</span>
                  <span>{formatMoney(order.total)}</span>
                </div>
              </div>
            </section>
          </>
        ) : null}

        {order ? (
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
              Meta
            </h3>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-[var(--muted)]">Placed</dt>
                  <dd className="font-medium">{formatDate(order.createdAt)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Updated</dt>
                  <dd className="font-medium">{formatDate(order.updatedAt)}</dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Email notification</dt>
                  <dd className="font-medium">
                    {order.emailed ? "Sent" : "Not sent"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">WhatsApp</dt>
                  <dd className="font-medium">
                    {order.whatsappSent
                      ? `Sent (${formatDate(order.whatsappSentAt)})`
                      : order.whatsappReason
                        ? `${order.whatsappReason}${
                            Number(order.whatsappAttempts || 0) > 0
                              ? ` · try ${order.whatsappAttempts}/3`
                              : ""
                          }`
                        : "Not sent"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Tracking WhatsApp</dt>
                  <dd className="font-medium">
                    {order.trackingWhatsAppSent
                      ? `Sent (${formatDate(order.trackingWhatsAppSentAt)})`
                      : order.trackingWhatsAppReason
                        ? `${order.trackingWhatsAppReason}${
                            Number(order.trackingWhatsAppAttempts || 0) > 0
                              ? ` · try ${order.trackingWhatsAppAttempts}/3`
                              : ""
                          }`
                        : "Not queued"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">TCS</dt>
                  <dd className="font-medium">
                    {order.tcsConsignmentNo
                      ? `CN ${order.tcsConsignmentNo} (${formatDate(order.tcsBookedAt)})`
                      : order.tcsStatus === "failed"
                        ? order.tcsMessage || "Booking failed"
                        : "Not sent"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Run Courier</dt>
                  <dd className="font-medium">
                    {order.runCourierConsignmentNo
                      ? `CN ${order.runCourierConsignmentNo} (${formatDate(order.runCourierBookedAt)})`
                      : order.runCourierStatus === "failed"
                        ? order.runCourierMessage || "Booking failed"
                        : "Not sent"}
                  </dd>
                  {order.runCourierVendorTitle || order.runCourierVendor ? (
                    <dd className="mt-1 text-sm text-[var(--muted)]">
                      Vendor:{" "}
                      {order.runCourierVendorTitle || order.runCourierVendor}
                    </dd>
                  ) : null}
                  {order.runCourierInvoiceLink ? (
                    <dd className="mt-1">
                      <a
                        href={order.runCourierInvoiceLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-medium text-[var(--accent)] hover:underline"
                      >
                        Open invoice
                      </a>
                    </dd>
                  ) : null}
                </div>
                <div>
                  <dt className="text-[var(--muted)]">Manual courier</dt>
                  <dd className="font-medium">
                    {order.manualCourierSent
                      ? `Sent (${formatDate(order.manualCourierAt)})`
                      : "Not marked"}
                  </dd>
                  {order.manualCourierSent ? (
                    <dd className="mt-1 text-sm text-[var(--muted)]">
                      {[
                        order.manualCourierCn
                          ? `CN ${order.manualCourierCn}`
                          : "",
                        order.manualCourierNote || "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "No CN / note"}
                    </dd>
                  ) : null}
                </div>
              </dl>
              {order.whatsappMessage ? (
                <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-3 text-xs text-[var(--ink-soft)]">
                  {order.whatsappMessage}
                </pre>
              ) : null}
              {order.trackingWhatsAppMessage ? (
                <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--surface-2)] p-3 text-xs text-[var(--ink-soft)]">
                  {order.trackingWhatsAppMessage}
                </pre>
              ) : null}
            </section>
        ) : null}
      </div>
    </div>
  );
}

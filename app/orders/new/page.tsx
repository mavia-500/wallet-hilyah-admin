"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import { parsePastedOrder } from "@/lib/parsePastedOrder";

interface DecodedToken {
  id: string;
  email: string;
  role: string;
  exp: number;
  iat: number;
}

interface DraftItem {
  title: string;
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
  "w-full rounded-lg border border-[var(--line)] bg-white px-2 py-2 text-sm";

function emptyDraft(): OrderDraft {
  return {
    fullName: "",
    email: "",
    phone: "",
    address: "",
    province: "",
    city: "",
    notes: "",
    delivery: "0",
    items: [{ title: "", color: "", qty: "1", unit: "0" }],
  };
}

function formatMoney(value: number) {
  return `Rs ${Number(value || 0).toLocaleString("en-PK")}`;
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

export default function NewOrderPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [draft, setDraft] = useState<OrderDraft>(emptyDraft);
  const [pasteText, setPasteText] = useState("");
  const [parseNotice, setParseNotice] = useState("");
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    router.push("/");
  };

  const fillFromPaste = () => {
    if (!pasteText.trim()) {
      setError("Paste order details first");
      setParseNotice("");
      setParseWarnings([]);
      return;
    }

    const { draft: parsed, warnings } = parsePastedOrder(pasteText);
    setDraft({
      fullName: parsed.fullName,
      email: parsed.email,
      phone: parsed.phone,
      address: parsed.address,
      province: parsed.province,
      city: parsed.city,
      notes: parsed.notes,
      delivery: parsed.delivery || "0",
      items: parsed.items.length
        ? parsed.items
        : [{ title: "", color: "", qty: "1", unit: "0" }],
    });
    setError("");
    setParseWarnings(warnings);
    setParseNotice(
      warnings.length
        ? "Form filled — check highlighted fields before creating."
        : "Form filled from pasted text. Review and create the order.",
    );
  };

  const updateDraft = (
    field: keyof Omit<OrderDraft, "items">,
    value: string,
  ) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const updateItem = (
    index: number,
    field: keyof DraftItem,
    value: string,
  ) => {
    setDraft((current) => {
      const items = current.items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      );
      return { ...current, items };
    });
  };

  const addItem = () => {
    setDraft((current) => ({
      ...current,
      items: [
        ...current.items,
        { title: "", color: "", qty: "1", unit: "0" },
      ],
    }));
  };

  const removeItem = (index: number) => {
    setDraft((current) => {
      if (current.items.length <= 1) return current;
      return {
        ...current,
        items: current.items.filter((_, itemIndex) => itemIndex !== index),
      };
    });
  };

  const createOrder = async () => {
    if (saving) return;

    const fullName = draft.fullName.trim();
    const phone = draft.phone.trim();
    const address = draft.address.trim();
    const email = draft.email.trim();

    if (!fullName || !phone || !address) {
      setError("Name, phone, and address are required");
      return;
    }
    if (email && !email.includes("@")) {
      setError("Enter a valid email or leave it blank");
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
      setError(
        "Each item needs a name, a quantity of at least 1, and a price of 0 or more",
      );
      return;
    }
    if (!Number.isFinite(Number(draft.delivery)) || Number(draft.delivery) < 0) {
      setError("Delivery must be 0 or more");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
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
            title: item.title.trim(),
            color: item.color.trim(),
            qty: Number(item.qty),
            unit: Number(item.unit),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to create order");
        return;
      }
      router.push(`/orders/${encodeURIComponent(data.order.orderId)}`);
    } catch (err) {
      console.error(err);
      setError("Could not reach the server");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading...
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  const totals = draftTotals(draft);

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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/orders"
              className="text-sm text-[var(--accent)] hover:underline"
            >
              ← Back to orders
            </Link>
            <h2 className="mt-2 text-xl font-bold">Create order</h2>
            <p className="text-sm text-gray-500">
              Add a phone or walk-in order manually
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/orders"
              className="rounded-lg border border-[var(--line)] bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={createOrder}
              disabled={saving}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? "Creating..." : "Create order"}
            </button>
          </div>
        </div>

        {error ? (
          <p className="rounded-md border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <section className="rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Paste order details
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            Paste WhatsApp / phone order text, then click Fill form. Review the
            fields below before creating.
          </p>
          <textarea
            className={`${fieldClass} mt-3 min-h-36 font-mono text-xs`}
            value={pasteText}
            onChange={(event) => setPasteText(event.target.value)}
            placeholder={`Example:\nName: Ali Khan\nPhone: 03001234567\nAddress: House 12, Street 4, Islamabad\nCity: Islamabad\n1x Gold Ring - Rs 2500\nDelivery: 250`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fillFromPaste}
              className="rounded-lg border border-[var(--accent)] bg-blue-50 px-4 py-2 text-sm font-medium text-[var(--accent)] hover:bg-blue-100"
            >
              Fill form from paste
            </button>
            <button
              type="button"
              onClick={() => {
                setPasteText("");
                setParseNotice("");
                setParseWarnings([]);
              }}
              className="rounded-lg border border-[var(--line)] bg-white px-4 py-2 text-sm hover:bg-gray-50"
            >
              Clear paste
            </button>
          </div>
          {parseNotice ? (
            <p className="mt-3 rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800">
              {parseNotice}
            </p>
          ) : null}
          {parseWarnings.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
              {parseWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </section>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="space-y-3 rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              Customer
            </h3>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Name</span>
              <input
                className={fieldClass}
                value={draft.fullName}
                onChange={(event) => updateDraft("fullName", event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Phone</span>
              <input
                className={fieldClass}
                value={draft.phone}
                onChange={(event) => updateDraft("phone", event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Email</span>
              <input
                type="email"
                className={fieldClass}
                value={draft.email}
                onChange={(event) => updateDraft("email", event.target.value)}
              />
            </label>
          </section>

          <section className="space-y-3 rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              Delivery
            </h3>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Address</span>
              <textarea
                className={`${fieldClass} min-h-20`}
                value={draft.address}
                onChange={(event) => updateDraft("address", event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">City</span>
              <input
                className={fieldClass}
                value={draft.city}
                onChange={(event) => updateDraft("city", event.target.value)}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Province</span>
              <input
                className={fieldClass}
                value={draft.province}
                onChange={(event) =>
                  updateDraft("province", event.target.value)
                }
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-500">Notes</span>
              <textarea
                className={`${fieldClass} min-h-16`}
                value={draft.notes}
                onChange={(event) => updateDraft("notes", event.target.value)}
              />
            </label>
          </section>
        </div>

        <section className="rounded-xl border border-[var(--line)] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
              Items
            </h3>
            <button
              type="button"
              onClick={addItem}
              className="rounded-md border border-[var(--line)] bg-white px-3 py-1 text-sm hover:bg-gray-50"
            >
              Add item
            </button>
          </div>
          <div className="space-y-3">
            {draft.items.map((item, index) => (
              <div
                key={`new-${index}`}
                className="grid gap-2 rounded-lg border border-[var(--line)] p-3 md:grid-cols-[1.4fr_1fr_90px_120px_auto]"
              >
                <label className="block text-sm">
                  <span className="mb-1 block text-gray-500">Product</span>
                  <input
                    className={fieldClass}
                    value={item.title}
                    onChange={(event) =>
                      updateItem(index, "title", event.target.value)
                    }
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-gray-500">Color</span>
                  <input
                    className={fieldClass}
                    value={item.color}
                    onChange={(event) =>
                      updateItem(index, "color", event.target.value)
                    }
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-gray-500">Qty</span>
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
                  <span className="mb-1 block text-gray-500">Unit price</span>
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
                    className="h-10 rounded-lg border border-red-300 px-3 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
                <p className="text-sm text-gray-500 md:col-span-5">
                  Line total {formatMoney(totals.lines[index] || 0)}
                </p>
              </div>
            ))}
          </div>

          <label className="mt-4 block max-w-xs text-sm">
            <span className="mb-1 block text-gray-500">Delivery</span>
            <input
              type="number"
              min={0}
              step="0.01"
              className={fieldClass}
              value={draft.delivery}
              onChange={(event) => updateDraft("delivery", event.target.value)}
            />
          </label>

          <div className="mt-4 space-y-1 border-t border-[var(--line)] pt-4 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-gray-500">Subtotal</span>
              <span>{formatMoney(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-gray-500">Delivery</span>
              <span>{formatMoney(totals.delivery)}</span>
            </div>
            <div className="flex justify-between gap-4 text-base font-semibold">
              <span>Grand total</span>
              <span>{formatMoney(totals.total)}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";
import { orderItemImageSrc } from "@/lib/orderImage";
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
  image: string;
  storeUrl: string;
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

function emptyItem(): DraftItem {
  return {
    title: "",
    color: "",
    qty: "1",
    unit: "0",
    image: "",
    storeUrl: "",
  };
}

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
    items: [emptyItem()],
  };
}

function withItemDefaults(
  item: Partial<DraftItem> & {
    title?: string;
    color?: string;
    qty?: string;
    unit?: string;
  },
): DraftItem {
  return {
    title: item.title || "",
    color: item.color || "",
    qty: item.qty || "1",
    unit: item.unit || "0",
    image: item.image || "",
    storeUrl: item.storeUrl || "",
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
  const [fetchingItemIndex, setFetchingItemIndex] = useState<number | null>(
    null,
  );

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
        ? parsed.items.map((item) => withItemDefaults(item))
        : [emptyItem()],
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
      items: [...current.items, emptyItem()],
    }));
  };

  const fetchItemFromStore = async (index: number) => {
    if (fetchingItemIndex != null || saving) return;
    const storeUrl = draft.items[index]?.storeUrl?.trim() || "";
    if (!storeUrl) {
      setError("Paste a storefront product link on that item first.");
      return;
    }

    setFetchingItemIndex(index);
    setError("");
    try {
      const res = await fetch("/api/storefront/product", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: storeUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Could not fetch that storefront product");
        return;
      }
      const product = data.product as {
        title?: string;
        color?: string;
        unitPrice?: number;
        image?: string;
        href?: string;
      };
      setDraft((current) => {
        const items = current.items.map((item, itemIndex) =>
          itemIndex === index
            ? {
                ...item,
                title: String(product.title || item.title),
                color: String(product.color || item.color),
                unit: String(
                  Number.isFinite(Number(product.unitPrice))
                    ? product.unitPrice
                    : item.unit,
                ),
                image: String(product.image || item.image),
                storeUrl: String(product.href || item.storeUrl),
              }
            : item,
        );
        return { ...current, items };
      });
    } catch (err) {
      console.error(err);
      setError("Could not reach the storefront product lookup");
    } finally {
      setFetchingItemIndex(null);
    }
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
            ...(item.image.trim() ? { image: item.image.trim() } : {}),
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/orders"
              className="text-sm text-[var(--accent)] hover:underline"
            >
              ← Back to orders
            </Link>
            <h2 className="mt-2 text-xl font-bold">Create order</h2>
            <p className="text-sm text-[var(--muted)]">
              Add a phone or walk-in order manually
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/orders"
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm font-medium hover:bg-[var(--surface-hover)]"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={createOrder}
              disabled={saving}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {saving ? "Creating..." : "Create order"}
            </button>
          </div>
        </div>

        {error ? (
          <p className="rounded-md border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}

        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-sm">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
            Paste order details
          </h3>
          <p className="mt-1 text-sm text-[var(--muted)]">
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
              className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)]"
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
              className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-sm hover:bg-[var(--surface-hover)]"
            >
              Clear paste
            </button>
          </div>
          {parseNotice ? (
            <p className="mt-3 rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-3 py-2 text-sm text-[var(--success)]">
              {parseNotice}
            </p>
          ) : null}
          {parseWarnings.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--warn)]">
              {parseWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
        </section>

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
                onChange={(event) => updateDraft("fullName", event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-[var(--muted)]">Phone</span>
              <input
                className={fieldClass}
                value={draft.phone}
                onChange={(event) => updateDraft("phone", event.target.value)}
                required
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-[var(--muted)]">Email</span>
              <input
                type="email"
                className={fieldClass}
                value={draft.email}
                onChange={(event) => updateDraft("email", event.target.value)}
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
                onChange={(event) => updateDraft("address", event.target.value)}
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
                onChange={(event) => updateDraft("notes", event.target.value)}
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
            {draft.items.map((item, index) => {
              const preview = orderItemImageSrc(item.image);
              return (
              <div
                key={`new-${index}`}
                className="grid gap-2 rounded-lg border border-[var(--line)] p-3 md:grid-cols-[1.4fr_1fr_90px_120px_auto]"
              >
                <label className="block text-sm md:col-span-5">
                  <span className="mb-1 block text-[var(--muted)]">
                    Storefront product link
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className={`${fieldClass} min-w-[16rem] flex-1`}
                      placeholder="https://www.hilyah.online/bifoldwallet/..."
                      value={item.storeUrl}
                      onChange={(event) =>
                        updateItem(index, "storeUrl", event.target.value)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => fetchItemFromStore(index)}
                      disabled={
                        fetchingItemIndex != null ||
                        saving ||
                        !item.storeUrl.trim()
                      }
                      className="rounded-lg border border-[var(--accent)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {fetchingItemIndex === index
                        ? "Fetching…"
                        : "Fetch from store"}
                    </button>
                  </div>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block text-[var(--muted)]">Product</span>
                  <input
                    className={fieldClass}
                    value={item.title}
                    onChange={(event) =>
                      updateItem(index, "title", event.target.value)
                    }
                  />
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
                <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--muted)] md:col-span-5">
                  {preview ? (
                    <img
                      src={preview}
                      alt={item.title || "Product"}
                      className="h-14 w-14 rounded-md border border-[var(--line)] object-cover"
                    />
                  ) : null}
                  <span>Line total {formatMoney(totals.lines[index] || 0)}</span>
                </div>
              </div>
              );
            })}
          </div>

          <label className="mt-4 block max-w-xs text-sm">
            <span className="mb-1 block text-[var(--muted)]">Delivery</span>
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
              <span className="text-[var(--muted)]">Subtotal</span>
              <span>{formatMoney(totals.subtotal)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[var(--muted)]">Delivery</span>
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

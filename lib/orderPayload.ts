export function text(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

export function money(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  return Math.round(amount * 100) / 100;
}

export function quantity(value: unknown) {
  const qty = Number(value);
  if (!Number.isFinite(qty) || qty < 1) return null;
  return Math.floor(qty);
}

export type NormalizedItem = {
  id?: string | number;
  title: string;
  image?: string;
  color: string;
  qty: number;
  unit: number;
  lineTotal: number;
};

function itemImage(value: unknown) {
  const image = text(value);
  if (!image) return "";
  if (image.startsWith("https://") || image.startsWith("http://")) return image;
  if (image.startsWith("/")) return image;
  return "";
}

export function normalizeItems(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) {
    return { error: "Add at least one item", items: [] as NormalizedItem[] };
  }

  const items: NormalizedItem[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== "object") {
      return {
        error:
          "Each item needs a name, a quantity of at least 1, and a price of 0 or more",
        items: [] as NormalizedItem[],
      };
    }

    const item = raw as {
      id?: unknown;
      title?: unknown;
      image?: unknown;
      color?: unknown;
      qty?: unknown;
      unit?: unknown;
    };
    const title = text(item.title);
    const qty = quantity(item.qty);
    const unit = money(item.unit);

    if (!title || qty == null || unit == null) {
      return {
        error:
          "Each item needs a name, a quantity of at least 1, and a price of 0 or more",
        items: [] as NormalizedItem[],
      };
    }

    const id =
      typeof item.id === "string" || typeof item.id === "number"
        ? item.id
        : undefined;
    const image = itemImage(item.image);

    items.push({
      ...(id !== undefined ? { id } : {}),
      ...(image ? { image } : {}),
      title,
      color: text(item.color),
      qty,
      unit,
      lineTotal: Math.round(qty * unit * 100) / 100,
    });
  }

  return { error: null, items };
}

export function parseOrderBody(body: unknown) {
  const data =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};

  const fullName = text(data.fullName);
  const phone = text(data.phone);
  const address = text(data.address);
  const email = text(data.email);

  if (!fullName || !phone || !address) {
    return { error: "Name, phone, and address are required" as const };
  }

  if (email && !email.includes("@")) {
    return { error: "Enter a valid email or leave it blank" as const };
  }

  const parsed = normalizeItems(data.items);
  if (parsed.error) {
    return { error: parsed.error };
  }

  const delivery = money(data.delivery);
  if (delivery == null) {
    return { error: "Delivery must be 0 or more" as const };
  }

  const subtotal =
    Math.round(
      parsed.items.reduce((sum, item) => sum + item.lineTotal, 0) * 100,
    ) / 100;
  const total = Math.round((subtotal + delivery) * 100) / 100;

  return {
    error: null,
    order: {
      fullName,
      email,
      phone,
      address,
      province: text(data.province),
      city: text(data.city),
      notes: text(data.notes),
      items: parsed.items,
      subtotal,
      delivery,
      total,
    },
  };
}

export function createManualOrderId() {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ADMIN-${stamp}-${rand}`;
}

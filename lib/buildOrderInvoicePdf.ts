import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export type InvoiceOrderItem = {
  title?: string;
  color?: string;
  qty?: number;
  unit?: number;
  lineTotal?: number;
};

export type InvoiceOrder = {
  orderId: string;
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  city?: string;
  province?: string;
  notes?: string;
  items?: InvoiceOrderItem[];
  subtotal?: number;
  delivery?: number;
  total?: number;
  tcsConsignmentNo?: string;
  tcsBookedAt?: Date | string | null;
  runCourierConsignmentNo?: string;
  runCourierBookedAt?: Date | string | null;
  runCourierVendorTitle?: string;
  runCourierVendor?: string;
  createdAt?: Date | string | null;
};

function money(value?: number) {
  const n = Number(value) || 0;
  return `Rs ${n.toLocaleString("en-PK")}`;
}

function asDate(value?: Date | string | null) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function wrapText(text: string, maxChars: number) {
  const words = String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  if (!words.length) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    if (word.length <= maxChars) {
      current = word;
    } else {
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      current = "";
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function buildOrderInvoicePdf(order: InvoiceOrder) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const margin = 40;
  let y = page.getHeight() - margin;

  const draw = (
    text: string,
    options?: {
      size?: number;
      weight?: "regular" | "bold";
      color?: ReturnType<typeof rgb>;
      x?: number;
    },
  ) => {
    const size = options?.size ?? 11;
    const used = options?.weight === "bold" ? bold : font;
    page.drawText(text, {
      x: options?.x ?? margin,
      y,
      size,
      font: used,
      color: options?.color ?? rgb(0.1, 0.1, 0.1),
    });
  };

  const cn =
    String(order.runCourierConsignmentNo || "").trim() ||
    String(order.tcsConsignmentNo || "").trim();
  const courierLabel = order.runCourierConsignmentNo
    ? order.runCourierVendorTitle || order.runCourierVendor || "Run Courier"
    : order.tcsConsignmentNo
      ? "TCS"
      : "";
  const courierAt = asDate(order.runCourierBookedAt || order.tcsBookedAt);

  draw("Hilyah Order Invoice", { size: 18, weight: "bold" });
  y -= 22;
  draw(`Order ID: ${order.orderId}`, { size: 11, weight: "bold" });
  y -= 16;
  draw(`Created: ${asDate(order.createdAt) || "-"}`, { size: 10 });
  y -= 14;
  if (cn) {
    draw(`Courier: ${courierLabel}${courierAt ? ` · ${courierAt}` : ""}`, {
      size: 10,
    });
    y -= 14;
    draw(`CN: ${cn}`, { size: 12, weight: "bold" });
    y -= 18;
  } else {
    y -= 4;
  }

  page.drawLine({
    start: { x: margin, y },
    end: { x: page.getWidth() - margin, y },
    thickness: 1,
    color: rgb(0.75, 0.75, 0.75),
  });
  y -= 22;

  draw("Ship to", { size: 12, weight: "bold" });
  y -= 16;
  for (const line of [
    order.fullName,
    order.phone,
    order.email || "",
    order.address,
    [order.city, order.province].filter(Boolean).join(", "),
  ]) {
    if (!line) continue;
    for (const wrapped of wrapText(line, 78)) {
      draw(wrapped, { size: 10 });
      y -= 13;
    }
  }

  y -= 8;
  page.drawLine({
    start: { x: margin, y },
    end: { x: page.getWidth() - margin, y },
    thickness: 1,
    color: rgb(0.75, 0.75, 0.75),
  });
  y -= 22;

  draw("Items", { size: 12, weight: "bold" });
  y -= 18;
  draw("Item", { size: 9, weight: "bold", x: margin });
  draw("Qty", { size: 9, weight: "bold", x: 360 });
  draw("Unit", { size: 9, weight: "bold", x: 410 });
  draw("Total", { size: 9, weight: "bold", x: 480 });
  y -= 12;

  const items = Array.isArray(order.items) ? order.items : [];
  for (const item of items) {
    if (y < 120) break;
    const title = [item.title || "Item", item.color].filter(Boolean).join(" · ");
    const qty = Math.max(0, Math.round(Number(item.qty) || 0));
    const unit = Number(item.unit) || 0;
    const lineTotal =
      Number(item.lineTotal) ||
      Math.round(qty * unit * 100) / 100;
    const titleLines = wrapText(title, 48);
    titleLines.forEach((line, index) => {
      draw(line, { size: 10, x: margin });
      if (index === 0) {
        draw(String(qty), { size: 10, x: 360 });
        draw(money(unit), { size: 10, x: 410 });
        draw(money(lineTotal), { size: 10, x: 480 });
      }
      y -= 13;
    });
    y -= 4;
  }

  y -= 6;
  page.drawLine({
    start: { x: margin, y },
    end: { x: page.getWidth() - margin, y },
    thickness: 1,
    color: rgb(0.75, 0.75, 0.75),
  });
  y -= 20;

  draw(`Subtotal: ${money(order.subtotal)}`, { size: 11, x: 360 });
  y -= 14;
  draw(`Delivery: ${money(order.delivery)}`, { size: 11, x: 360 });
  y -= 16;
  draw(`COD / Total: ${money(order.total)}`, {
    size: 13,
    weight: "bold",
    x: 360,
  });

  if (order.notes?.trim()) {
    y -= 28;
    draw("Notes", { size: 11, weight: "bold" });
    y -= 14;
    for (const line of wrapText(order.notes.trim(), 78)) {
      draw(line, { size: 10 });
      y -= 13;
    }
  }

  return Buffer.from(await pdf.save());
}

export function invoicePdfFileName(orderId: string, used: Set<string>) {
  const base = String(orderId || "order")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 60) || "order";
  let name = `${base}.pdf`;
  let i = 2;
  while (used.has(name.toLowerCase())) {
    name = `${base}-${i}.pdf`;
    i += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

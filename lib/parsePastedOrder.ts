export type PastedDraftItem = {
  title: string;
  color: string;
  qty: string;
  unit: string;
};

export type PastedOrderDraft = {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  province: string;
  city: string;
  notes: string;
  items: PastedDraftItem[];
  delivery: string;
};

const LABEL_ALIASES: Record<string, keyof PastedOrderDraft | "item"> = {
  name: "fullName",
  fullname: "fullName",
  customer: "fullName",
  customername: "fullName",
  phone: "phone",
  mobile: "phone",
  contact: "phone",
  number: "phone",
  whatsapp: "phone",
  email: "email",
  mail: "email",
  address: "address",
  addr: "address",
  location: "address",
  city: "city",
  province: "province",
  state: "province",
  notes: "notes",
  note: "notes",
  remark: "notes",
  remarks: "notes",
  delivery: "delivery",
  shipping: "delivery",
  deliverycharges: "delivery",
  shippingcharges: "delivery",
  item: "item",
  items: "item",
  product: "item",
  products: "item",
  order: "item",
};

const CITY_HINTS = [
  "islamabad",
  "rawalpindi",
  "lahore",
  "karachi",
  "peshawar",
  "multan",
  "faisalabad",
  "gujranwala",
  "sialkot",
  "quetta",
  "hyderabad",
  "abbottabad",
  "sargodha",
  "bahawalpur",
];

const PROVINCE_HINTS = [
  "punjab",
  "sindh",
  "kpk",
  "khyber",
  "balochistan",
  "gilgit",
  "azad kashmir",
  "ict",
];

function cleanLine(line: string) {
  return line
    .replace(/^[-*•]+\s*/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
}

function normalizeLabel(label: string) {
  return label.toLowerCase().replace(/[^a-z]/g, "");
}

function extractPhone(text: string) {
  const match = text.match(
    /(?:\+?92|0)?\s*3\d{2}[\s-]?\d{3}[\s-]?\d{4}|\+?92[\s-]?\d{10}|0\d{10}/,
  );
  if (!match) return "";
  return match[0].replace(/[^\d+]/g, "");
}

function extractMoney(text: string) {
  const match = text.match(
    /(?:rs\.?|pkr|rupees?)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)/i,
  );
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(amount) ? amount : null;
}

function parseItemLine(line: string): PastedDraftItem | null {
  const cleaned = cleanLine(line);
  if (!cleaned) return null;

  let qty = 1;
  let working = cleaned;

  const leadingQty = working.match(/^(\d+)\s*[x×]\s*(.+)$/i);
  if (leadingQty) {
    qty = Math.max(1, Number(leadingQty[1]) || 1);
    working = leadingQty[2].trim();
  } else {
    const trailingQty = working.match(/^(.+?)\s*[x×]\s*(\d+)\s*$/i);
    if (trailingQty) {
      working = trailingQty[1].trim();
      qty = Math.max(1, Number(trailingQty[2]) || 1);
    } else {
      const qtyLabel = working.match(/^qty[:\s]+(\d+)\s*[-\s]+(.+)$/i);
      if (qtyLabel) {
        qty = Math.max(1, Number(qtyLabel[1]) || 1);
        working = qtyLabel[2].trim();
      } else {
        const qtyInline = working.match(/^(.+?)\s*[-,]?\s*qty[:\s]+(\d+)\b/i);
        if (qtyInline) {
          working = qtyInline[1].trim();
          qty = Math.max(1, Number(qtyInline[2]) || 1);
        }
      }
    }
  }

  let unit = 0;
  const priceMatch = working.match(
    /(?:@|rs\.?|pkr|=|:)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]+)?)\s*(?:rs\.?|pkr)?$/i,
  );
  if (priceMatch) {
    const amount = Number(priceMatch[1].replace(/,/g, ""));
    if (Number.isFinite(amount)) {
      unit = amount;
      working = working
        .slice(0, priceMatch.index)
        .replace(/[-–|:@\s]+$/, "")
        .trim();
    }
  }

  let color = "";
  const colorMatch = working.match(/(?:color|colour)\s*[:\-]?\s*([^,|/-]+)/i);
  if (colorMatch) {
    color = colorMatch[1].trim();
    working = working
      .replace(colorMatch[0], "")
      .replace(/[|,/\-]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  } else {
    const parts = working.split(/\s*[|/]\s*|\s+-\s+/);
    if (parts.length >= 2 && parts[1].trim().split(/\s+/).length <= 3) {
      color = parts[1].trim();
      working = parts[0].trim();
    }
  }

  const title = working.replace(/\s{2,}/g, " ").trim();
  if (!title) return null;

  return {
    title,
    color,
    qty: String(qty),
    unit: String(unit),
  };
}

function looksLikeItem(line: string) {
  return (
    /\b(?:qty|x\s*\d+|\d+\s*x|rs\.?|pkr|@\s*\d)/i.test(line) ||
    /[-–|].*\d/.test(line)
  );
}

function detectCity(text: string) {
  const lower = text.toLowerCase();
  return CITY_HINTS.find((city) => lower.includes(city)) || "";
}

function detectProvince(text: string) {
  const lower = text.toLowerCase();
  if (lower.includes("khyber") || lower.includes("kpk")) return "KPK";
  const hit = PROVINCE_HINTS.find((p) => lower.includes(p));
  if (!hit) return "";
  return hit
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function splitLabeled(line: string) {
  const match = line.match(/^([A-Za-z][A-Za-z\s_/]*)\s*[:\-]\s*(.+)$/);
  if (!match) return null;
  const key = normalizeLabel(match[1]);
  const field = LABEL_ALIASES[key];
  if (!field) return null;
  return { field, value: match[2].trim() };
}

export function parsePastedOrder(raw: string): {
  draft: PastedOrderDraft;
  warnings: string[];
} {
  const warnings: string[] = [];
  const draft: PastedOrderDraft = {
    fullName: "",
    email: "",
    phone: "",
    address: "",
    province: "",
    city: "",
    notes: "",
    items: [],
    delivery: "0",
  };

  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const unlabeled: string[] = [];
  const noteBits: string[] = [];

  for (const line of lines) {
    const labeled = splitLabeled(line);
    if (labeled) {
      if (labeled.field === "item") {
        const item = parseItemLine(labeled.value);
        if (item) draft.items.push(item);
        continue;
      }
      if (labeled.field === "phone") {
        draft.phone = extractPhone(labeled.value) || labeled.value;
        continue;
      }
      if (labeled.field === "delivery") {
        const amount = extractMoney(labeled.value);
        draft.delivery = String(amount ?? 0);
        continue;
      }
      if (labeled.field === "email") {
        draft.email = labeled.value;
        continue;
      }
      if (
        labeled.field === "fullName" ||
        labeled.field === "address" ||
        labeled.field === "province" ||
        labeled.field === "city" ||
        labeled.field === "notes"
      ) {
        draft[labeled.field] = labeled.value;
      }
      continue;
    }

    const phoneOnly = extractPhone(line);
    if (phoneOnly && line.replace(/[^\d+]/g, "").length >= 10 && !draft.phone) {
      draft.phone = phoneOnly;
      continue;
    }

    unlabeled.push(line);
  }

  for (const line of unlabeled) {
    const deliveryMatch = line.match(
      /^(?:delivery|shipping)(?:\s*charges?)?\s*[:\-]?\s*(.+)$/i,
    );
    if (deliveryMatch) {
      const amount = extractMoney(deliveryMatch[1]);
      draft.delivery = String(amount ?? 0);
      continue;
    }

    if (!draft.fullName && !looksLikeItem(line) && !extractPhone(line)) {
      const maybeName = cleanLine(line);
      if (
        maybeName.split(/\s+/).length <= 5 &&
        !/\d{4,}/.test(maybeName) &&
        !/house|street|sector|road|near|islamabad|lahore|karachi/i.test(
          maybeName,
        )
      ) {
        draft.fullName = maybeName;
        continue;
      }
    }

    if (looksLikeItem(line)) {
      const item = parseItemLine(line);
      if (item) {
        draft.items.push(item);
        continue;
      }
    }

    if (
      /house|street|st\.|road|sector|phase|block|colony|near|mohalla|village/i.test(
        line,
      ) ||
      (!draft.address && line.length > 18)
    ) {
      draft.address = draft.address ? `${draft.address}, ${line}` : line;
      continue;
    }

    noteBits.push(line);
  }

  if (!draft.city && draft.address) {
    const city = detectCity(draft.address);
    if (city) {
      draft.city = city.charAt(0).toUpperCase() + city.slice(1);
    }
  }

  if (!draft.province) {
    draft.province = detectProvince(
      `${draft.address} ${draft.city} ${noteBits.join(" ")}`,
    );
  }

  if (!draft.notes && noteBits.length) {
    draft.notes = noteBits.join("\n");
  } else if (noteBits.length) {
    draft.notes = [draft.notes, ...noteBits].filter(Boolean).join("\n");
  }

  if (!draft.items.length) {
    draft.items.push({ title: "", color: "", qty: "1", unit: "0" });
    warnings.push("No items detected — add them manually.");
  }

  if (!draft.fullName) warnings.push("Name not found.");
  if (!draft.phone) warnings.push("Phone not found.");
  if (!draft.address) warnings.push("Address not found.");

  return { draft, warnings };
}

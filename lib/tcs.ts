/**
 * TCS Connect booking client.
 * Docs: Authorization bearer + Booking Create.
 *
 * Env:
 *   TCS_BASE_URL            production https://ociconnect.tcscourier.com
 *   TCS_BEARER_TOKEN        bearer from /auth/api/auth (or client id + secret)
 *   TCS_CLIENT_ID
 *   TCS_CLIENT_SECRET
 *   TCS_ACCESS_TOKEN        optional ecom accesstoken for the booking body
 *   TCS_USERNAME / TCS_PASSWORD
 *   TCS_ACCOUNT             shipper tcsaccount
 *   TCS_COST_CENTER_CODE
 *   TCS_SHIPPER_NAME
 *   TCS_SHIPPER_ADDRESS
 *   TCS_SHIPPER_CITY
 *   TCS_SHIPPER_MOBILE      11 digits, 03xxxxxxxxx
 *   TCS_SERVICE_CODE        default O
 */

export type TcsOrderInput = {
  orderId: string;
  fullName: string;
  email?: string;
  phone: string;
  address: string;
  city?: string;
  notes?: string;
  items: Array<{
    title?: string;
    qty?: number;
    unit?: number;
    lineTotal?: number;
  }>;
  subtotal: number;
  total: number;
};

type TcsJson = Record<string, unknown>;

const SHIPPER_KEYS = [
  "TCS_ACCOUNT",
  "TCS_COST_CENTER_CODE",
  "TCS_SHIPPER_NAME",
  "TCS_SHIPPER_ADDRESS",
  "TCS_SHIPPER_CITY",
  "TCS_SHIPPER_MOBILE",
] as const;

function env(name: string) {
  return process.env[name]?.trim() || "";
}

export function tcsBaseUrl() {
  return (env("TCS_BASE_URL") || "https://ociconnect.tcscourier.com").replace(
    /\/$/,
    "",
  );
}

export function toTcsMobile(phone?: string) {
  let digits = (phone || "").replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("92") && digits.length >= 12) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.length === 10 && digits.startsWith("3")) {
    digits = `0${digits}`;
  }
  return digits;
}

function clip(value: string, max: number) {
  return value.trim().slice(0, max);
}

function moneyInt(value: number, min = 0, max = 250000) {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function splitName(fullName: string) {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .map((part) => clip(part, 50))
    .filter((part) => part.length >= 1);

  const named = (value: string, fallback: string) =>
    value.length >= 3 ? value : fallback;

  if (parts.length >= 3) {
    return {
      firstname: named(parts[0], "Customer"),
      middlename: named(parts[1], "Name"),
      lastname: named(parts.slice(2).join(" "), ""),
    };
  }
  if (parts.length === 2) {
    return {
      firstname: named(parts[0], "Customer"),
      middlename: named(parts[1], named(parts[0], "Name")),
      lastname: "",
    };
  }
  const only = named(parts[0] || "", "Customer");
  return { firstname: only, middlename: only, lastname: "" };
}

function splitAddress(address: string) {
  const clean = address.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  let rest = clean;
  while (rest && chunks.length < 3) {
    if (rest.length <= 120) {
      chunks.push(rest);
      break;
    }
    let cut = rest.lastIndexOf(" ", 120);
    if (cut < 3) cut = 120;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return {
    address1: chunks[0] || "",
    address2: chunks[1] || "",
    address3: chunks[2] || "",
  };
}

function shipmentDate() {
  const now = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(now.getUTCDate())}/${pad(now.getUTCMonth() + 1)}/${now.getUTCFullYear()} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
}

export function tcsSetupError(): string {
  const missing: string[] = [];
  const hasBearer = Boolean(env("TCS_BEARER_TOKEN"));
  const hasClient = Boolean(env("TCS_CLIENT_ID") && env("TCS_CLIENT_SECRET"));
  if (!hasBearer && !hasClient) missing.push("TCS_BEARER_TOKEN");
  for (const key of SHIPPER_KEYS) {
    if (!env(key)) missing.push(key);
  }
  if (missing.length) {
    return `TCS is not configured. Add ${missing.join(", ")} in .env.local and restart the admin server.`;
  }
  if (toTcsMobile(env("TCS_SHIPPER_MOBILE")).length !== 11) {
    return "TCS_SHIPPER_MOBILE must be 11 digits, like 03001234567.";
  }
  return "";
}

function errorMessage(data: TcsJson | null, fallback: string) {
  if (!data) return fallback;
  if (typeof data.message === "string" && data.message.trim()) {
    return data.message.trim();
  }
  if (typeof data.MESSAGE === "string" && data.MESSAGE.trim()) {
    return data.MESSAGE.trim();
  }
  if (Array.isArray(data.error)) {
    const parts = data.error
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const row = item as TcsJson;
        return String(row.errorname || row.message || "").trim();
      })
      .filter(Boolean);
    if (parts.length) return parts.join("; ");
  }
  return fallback;
}

async function tcsFetch(
  path: string,
  method: "GET" | "POST",
  body: unknown,
  bearer?: string,
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${tcsBaseUrl()}${path}`, {
      method,
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let data: TcsJson | null = null;
    if (text) {
      try {
        data = JSON.parse(text) as TcsJson;
      } catch {
        data = { message: text.slice(0, 500) };
      }
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

async function tcsCall(
  path: string,
  body: unknown,
  bearer?: string,
  preferred: "GET" | "POST" = "GET",
) {
  const first = await tcsFetch(path, preferred, body, bearer);
  if (first.ok || (first.status !== 405 && first.status !== 404)) return first;
  return tcsFetch(path, preferred === "GET" ? "POST" : "GET", body, bearer);
}

async function getBearerToken() {
  const direct = env("TCS_BEARER_TOKEN");
  if (direct) return direct;

  const clientid = env("TCS_CLIENT_ID");
  const clientsecret = env("TCS_CLIENT_SECRET");
  const result = await tcsCall("/auth/api/auth", { clientid, clientsecret });
  const payload = (result.data?.result || result.data) as TcsJson | null;
  const token = String(payload?.accessToken || payload?.accesstoken || "");
  if (!result.ok || !token) {
    throw new Error(
      errorMessage(result.data, "TCS authorization failed. Check the bearer token."),
    );
  }
  return token;
}

async function getBookingAccessToken(bearer: string) {
  const direct = env("TCS_ACCESS_TOKEN");
  if (direct) return direct;

  const username = env("TCS_USERNAME");
  const password = env("TCS_PASSWORD");
  if (!username || !password) return bearer;

  const result = await tcsCall(
    "/ecom/api/authentication/token",
    { username, password },
    bearer,
  );
  const token = String(
    result.data?.accesstoken || result.data?.accessToken || "",
  );
  if (!result.ok || !token) {
    throw new Error(
      errorMessage(result.data, "TCS username/password authentication failed."),
    );
  }
  return token;
}

function buildPayload(order: TcsOrderInput, accesstoken: string) {
  const names = splitName(order.fullName || "Customer");
  const address = splitAddress(order.address || "");
  const city = clip(order.city || "", 50);
  const mobile = toTcsMobile(order.phone);
  const shipperAddress = splitAddress(env("TCS_SHIPPER_ADDRESS"));
  const items = (order.items || []).filter((item) => (item.qty || 0) > 0);
  const skuSource = items.length
    ? items
    : [{ title: "Order items", qty: 1, unit: order.total, lineTotal: order.total }];

  const skus = skuSource.map((item) => {
    const quantity = Math.max(1, Math.round(Number(item.qty) || 1));
    const unit = moneyInt(
      Number(item.unit) || Number(item.lineTotal) / quantity || order.total,
      1,
    );
    return {
      description: clip(item.title || "Item", 200),
      quantity,
      weight: 0.5,
      uom: "KG",
      unitprice: unit,
      declaredvalue: moneyInt(Number(item.lineTotal) || unit * quantity),
      insuredvalue: null,
    };
  });

  const content = clip(
    skuSource
      .map((item) => item.title || "")
      .filter(Boolean)
      .join(", ") || "Order items",
    200,
  );
  const remarks = clip(
    ["Allow to open", order.notes?.trim() || `Order ${order.orderId}`]
      .filter(Boolean)
      .join(" | "),
    500,
  );

  return {
    accesstoken,
    consignmentno: "",
    shipperinfo: {
      tcsaccount: clip(env("TCS_ACCOUNT"), 12),
      shippername: clip(env("TCS_SHIPPER_NAME"), 50),
      address1: clip(shipperAddress.address1, 120),
      ...(shipperAddress.address2
        ? { address2: clip(shipperAddress.address2, 120) }
        : {}),
      countrycode: "PK",
      countryname: "Pakistan",
      ...(env("TCS_SHIPPER_CITY_CODE")
        ? { citycode: clip(env("TCS_SHIPPER_CITY_CODE"), 5) }
        : {}),
      cityname: clip(env("TCS_SHIPPER_CITY"), 50),
      mobile: toTcsMobile(env("TCS_SHIPPER_MOBILE")),
    },
    consigneeinfo: {
      firstname: names.firstname,
      middlename: names.middlename,
      ...(names.lastname ? { lastname: names.lastname } : {}),
      address1: clip(address.address1, 120),
      ...(address.address2 ? { address2: clip(address.address2, 120) } : {}),
      ...(address.address3 ? { address3: clip(address.address3, 120) } : {}),
      countrycode: "PK",
      countryname: "Pakistan",
      cityname: city,
      ...(order.email && order.email.length >= 3
        ? { email: clip(order.email, 50) }
        : {}),
      mobile,
    },
    shipmentinfo: {
      costcentercode: clip(env("TCS_COST_CENTER_CODE"), 20),
      referenceno: clip(order.orderId, 50),
      contentdesc: content,
      servicecode: clip(env("TCS_SERVICE_CODE") || "O", 6),
      shipmentdate: shipmentDate(),
      currency: "PKR",
      codamount: moneyInt(order.total),
      declaredvalue: moneyInt(order.subtotal || order.total),
      insuredvalue: null,
      weightinkg: Math.max(0.5, skus.length * 0.5),
      pieces: 1,
      fragile: false,
      ...(remarks.length >= 3 ? { remarks } : {}),
      skus,
    },
  };
}

export function orderReadyForTcs(order: TcsOrderInput) {
  if (toTcsMobile(order.phone).length !== 11) {
    return "Customer phone must be an 11-digit mobile number like 03001234567.";
  }
  if ((order.city || "").trim().length < 3) {
    return "This order needs a city before it can be sent to TCS.";
  }
  if ((order.address || "").trim().length < 3) {
    return "This order needs a delivery address before it can be sent to TCS.";
  }
  if ((order.fullName || "").trim().length < 3) {
    return "Customer name must be at least 3 characters.";
  }
  return "";
}

export async function createTcsBooking(order: TcsOrderInput) {
  const setup = tcsSetupError();
  if (setup) return { ok: false as const, status: 500, message: setup };

  const ready = orderReadyForTcs(order);
  if (ready) return { ok: false as const, status: 400, message: ready };

  try {
    const bearer = await getBearerToken();
    const accesstoken = await getBookingAccessToken(bearer);
    const payload = buildPayload(order, accesstoken);
    const result = await tcsFetch(
      "/ecom/api/booking/create",
      "POST",
      payload,
      bearer,
    );
    const data = result.data;
    const consignmentNo = String(
      data?.consignmentNo || data?.consignmentno || "",
    ).trim();
    const success =
      result.ok &&
      Boolean(consignmentNo) &&
      (data?.status === true ||
        String(data?.code) === "200" ||
        String(data?.response || "").toUpperCase() === "SUCCESS");

    if (!success) {
      return {
        ok: false as const,
        status: result.status === 401 ? 401 : 502,
        message: errorMessage(data, "TCS rejected this booking."),
      };
    }

    return {
      ok: true as const,
      status: 200,
      consignmentNo,
      message:
        typeof data?.message === "string" && data.message
          ? data.message
          : "Booked on TCS",
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      ok: false as const,
      status: 502,
      message: aborted
        ? "TCS did not respond in time. Try again."
        : error instanceof Error
          ? error.message
          : "Could not reach TCS.",
    };
  }
}

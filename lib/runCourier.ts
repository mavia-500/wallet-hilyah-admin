/**
 * Run Courier booking client (portal.runcourier.com).
 * Docs: RUN COURIERS API V4 — Create Order POST JSON.
 *
 * Env:
 *   RUN_COURIER_BASE_URL      default https://portal.runcourier.com
 *   RUN_COURIER_AUTH_KEY      auth_key from Api Setting
 *   RUN_COURIER_CLIENT_CODE   client_code from Api Setting
 *   RUN_COURIER_PROFILE_ID    profile_id from ProductAndService / profiles
 *   RUN_COURIER_ORIGIN_CITY   origin city name (e.g. Islamabad)
 *   RUN_COURIER_SERVICE       service_type (default Overnight)
 *   RUN_COURIER_PRODUCT       product name (defaults to service)
 *   RUN_COURIER_WEIGHT_KG     default parcel weight kg (default 0.5)
 *
 * api_vendor is chosen in admin at booking time (not auto-set).
 */

export type RunCourierVendor = {
  id: string;
  title: string;
  bookingApiId?: string;
  gatewayId?: string;
};

export type RunCourierOrderInput = {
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
  apiVendor: string;
  apiVendorTitle?: string;
};

type RunJson = Record<string, unknown>;

function env(name: string) {
  return process.env[name]?.trim() || "";
}

function isTcsRunCourierVendor(apiVendor: string, apiVendorTitle?: string) {
  const hay = `${apiVendor} ${apiVendorTitle || ""}`.toLowerCase();
  return /\btcs\b/.test(hay) || hay.includes("tcs");
}

function normalizeCityKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ProductAndService lists TCS-specific services (e.g. "TCS Overnight").
 * Plain "Overnight" is rejected for the TCS vendor with city/service errors.
 */
function resolveServiceAndProduct(
  apiVendor: string,
  apiVendorTitle?: string,
): { service: string; product: string } {
  const configured = env("RUN_COURIER_SERVICE") || "Overnight";
  const configuredProduct = env("RUN_COURIER_PRODUCT") || configured;

  if (!isTcsRunCourierVendor(apiVendor, apiVendorTitle)) {
    return { service: configured, product: configuredProduct };
  }

  const key = configured.toLowerCase().replace(/\s+/g, " ").trim();
  const tcsServiceByBase: Record<string, string> = {
    overnight: "TCS Overnight",
    overland: "TCS Overland",
    detained: "TCS Detained",
    "tcs overnight": "TCS Overnight",
    "tcs overland": "TCS Overland",
    "tcs detained": "TCS Detained",
  };
  const service =
    tcsServiceByBase[key] ||
    (key.startsWith("tcs ") ? configured : `TCS ${configured}`);

  const productByService: Record<string, string> = {
    "TCS Overnight": "Overnight",
    "TCS Overland": "OverLand",
    "TCS Detained": "DETAINED",
  };

  return {
    service,
    product: productByService[service] || configuredProduct,
  };
}

async function listCitiesByApiId(apiId: string): Promise<string[]> {
  const id = String(apiId || "").trim();
  if (!id || id === "0") return [];

  try {
    const result = await runFetch("/API/GetCitiesByApi.php", "POST", {
      api_id: id,
    });
    const data =
      result.data && typeof result.data === "object" && !Array.isArray(result.data)
        ? (result.data as RunJson)
        : null;
    const rows = Array.isArray(data?.data) ? data.data : [];
    const cities: string[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const name = String((row as RunJson).city_name ?? "").trim();
      if (name) cities.push(name);
    }
    return cities;
  } catch {
    return [];
  }
}

function matchCityFromList(requested: string, cities: string[]) {
  const wanted = cityName(requested);
  if (!wanted) return "";
  if (!cities.length) return wanted;

  const wantedKey = normalizeCityKey(wanted);
  const exact = cities.find((c) => normalizeCityKey(c) === wantedKey);
  if (exact) return exact.trim();

  const starts = cities.find((c) =>
    normalizeCityKey(c).startsWith(wantedKey),
  );
  if (starts) return starts.trim();

  const contains = cities.find((c) =>
    normalizeCityKey(c).includes(wantedKey),
  );
  if (contains) return contains.trim();

  return wanted;
}

async function resolveVendorForBooking(
  apiVendor: string,
  apiVendorTitle?: string,
): Promise<RunCourierVendor | null> {
  const listed = await listRunCourierVendors();
  if (!listed.ok) return null;
  const id = String(apiVendor || "").trim();
  const title = String(apiVendorTitle || "").trim().toLowerCase();
  if (title) {
    const byTitle = listed.vendors.find(
      (v) => v.id === id && v.title.toLowerCase() === title,
    );
    if (byTitle) return byTitle;
  }
  return listed.vendors.find((v) => v.id === id) || null;
}

export function runCourierBaseUrl() {
  return (
    env("RUN_COURIER_BASE_URL") || "https://portal.runcourier.com"
  ).replace(/\/$/, "");
}

export function toPkMobile(phone?: string) {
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

/** TCS rejects punctuation in shipment text. Keep letters, numbers, and spaces. */
function withoutSpecialSymbols(value: string) {
  return value
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function moneyAmount(value: number) {
  const n = Number(value) || 0;
  if (!Number.isFinite(n) || n < 0) return "0";
  return String(Math.round(n * 100) / 100);
}

function cityName(city?: string) {
  const cleaned = clip((city || "").replace(/\s+/g, " "), 80);
  if (!cleaned) return "";
  // Run Courier city matching is picky; normalize "ISLAMABAD" -> "Islamabad".
  return cleaned
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function orderDate() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function runCourierSetupError(): string {
  const missing: string[] = [];
  if (!env("RUN_COURIER_AUTH_KEY")) missing.push("RUN_COURIER_AUTH_KEY");
  if (!env("RUN_COURIER_CLIENT_CODE")) missing.push("RUN_COURIER_CLIENT_CODE");
  if (!env("RUN_COURIER_PROFILE_ID")) missing.push("RUN_COURIER_PROFILE_ID");
  if (!env("RUN_COURIER_ORIGIN_CITY")) missing.push("RUN_COURIER_ORIGIN_CITY");
  if (missing.length) {
    return `Run Courier is not configured. Add ${missing.join(", ")} in .env.local and restart the admin server.`;
  }
  return "";
}

export function orderReadyForRunCourier(order: RunCourierOrderInput) {
  if (toPkMobile(order.phone).length !== 11) {
    return "Customer phone must be an 11-digit mobile number like 03001234567.";
  }
  if (cityName(order.city).length < 3) {
    return "This order needs a city before it can be sent to Run Courier.";
  }
  if ((order.address || "").trim().length < 3) {
    return "This order needs a delivery address before it can be sent to Run Courier.";
  }
  if ((order.fullName || "").trim().length < 3) {
    return "Customer name must be at least 3 characters.";
  }
  return "";
}

function errorMessage(data: RunJson | string | null, fallback: string) {
  if (data == null) return fallback;
  if (typeof data === "string") {
    const text = data.replace(/^"+|"+$/g, "").trim();
    return text || fallback;
  }
  for (const key of ["message", "Message", "error", "Error", "msg", "Msg"]) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return fallback;
}

function pickTracking(data: RunJson | null) {
  if (!data) return "";
  const value = data.tracking_no ?? data.TrackingNo ?? data.trackingNo;
  if (value != null && String(value).trim()) return String(value).trim();
  return "";
}

function pickInvoiceLink(data: RunJson | null) {
  if (!data) return "";
  const direct = data.invoice_link ?? data.invoiceLink ?? data.InvoiceLink;
  if (typeof direct === "string" && direct.trim()) return direct.trim();

  const portalId = data.id ?? data.order_id;
  if (portalId != null && String(portalId).trim()) {
    return `${runCourierBaseUrl()}/invoicehtml.php?order_id=${encodeURIComponent(String(portalId).trim())}&booking=1`;
  }
  return "";
}

function pickPortalOrderId(data: RunJson | null) {
  if (!data || data.id == null) return "";
  return String(data.id).trim();
}

function isSuccess(data: RunJson | null, tracking: string) {
  if (!tracking || !data) return false;
  const message = String(data.message || "").toLowerCase();
  if (message.includes("created successfully") || message.includes("success")) {
    return true;
  }
  if (data.error || data.Error) return false;
  return Boolean(tracking);
}

async function runFetch(
  path: string,
  method: "GET" | "POST",
  body?: Record<string, unknown>,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (method === "POST") headers["Content-Type"] = "application/json";

    const res = await fetch(`${runCourierBaseUrl()}${path}`, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(body || {}) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: RunJson | RunJson[] | string | null = null;
    if (text) {
      try {
        data = JSON.parse(text) as RunJson | RunJson[];
      } catch {
        data = text.trim();
      }
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export async function listRunCourierVendors() {
  const setup = runCourierSetupError();
  if (setup) {
    return { ok: false as const, status: 500, message: setup, vendors: [] as RunCourierVendor[] };
  }

  try {
    const result = await runFetch(
      "/API/getThirdpartyApiAndGateways.php",
      "GET",
    );
    const data =
      result.data && typeof result.data === "object" && !Array.isArray(result.data)
        ? (result.data as RunJson)
        : null;
    const rows = Array.isArray(data?.API) ? data.API : [];
    const vendors: RunCourierVendor[] = [];
    const seen = new Set<string>();

    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const item = row as RunJson;
      const id = String(item.id ?? "").trim();
      const title = String(item.title ?? id).trim();
      if (!id || !title) continue;
      const key = `${id}::${title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      vendors.push({
        id,
        title,
        bookingApiId:
          item.booking_api_id != null ? String(item.booking_api_id) : undefined,
        gatewayId:
          item.gateway_id != null ? String(item.gateway_id) : undefined,
      });
    }

    if (!vendors.length) {
      return {
        ok: false as const,
        status: 502,
        message: "Run Courier returned no vendors.",
        vendors: [],
      };
    }

    return { ok: true as const, status: 200, message: "", vendors };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      ok: false as const,
      status: 502,
      message: aborted
        ? "Run Courier did not respond in time."
        : error instanceof Error
          ? error.message
          : "Could not load Run Courier vendors.",
      vendors: [],
    };
  }
}

function buildPayload(
  order: RunCourierOrderInput,
  options?: { destination?: string; origin?: string },
) {
  const items = (order.items || []).filter((item) => (item.qty || 0) > 0);
  const productDescription = clip(
    items
      .map((item) => {
        const title = item.title || "Item";
        const qty = Math.max(1, Math.round(Number(item.qty) || 1));
        return `${title} x${qty}`;
      })
      .join(", ") || "Order items",
    500,
  );
  const pieces = Math.max(
    1,
    items.reduce(
      (sum, item) => sum + Math.max(0, Math.round(Number(item.qty) || 0)),
      0,
    ) || 1,
  );
  const weight = Math.max(
    0.5,
    Number(env("RUN_COURIER_WEIGHT_KG") || 0.5) || 0.5,
  );
  const tcs = isTcsRunCourierVendor(order.apiVendor, order.apiVendorTitle);
  const plain = (value: string) => (tcs ? withoutSpecialSymbols(value) : value);
  const { service, product } = resolveServiceAndProduct(
    order.apiVendor,
    order.apiVendorTitle,
  );
  const destination =
    options?.destination || cityName(plain(order.city || ""));
  const origin =
    options?.origin || cityName(plain(env("RUN_COURIER_ORIGIN_CITY")));

  return {
    client_code: env("RUN_COURIER_CLIENT_CODE"),
    auth_key: env("RUN_COURIER_AUTH_KEY"),
    service_type: service,
    product,
    profile_id: env("RUN_COURIER_PROFILE_ID"),
    origin,
    receiver_phone: toPkMobile(order.phone),
    destination,
    receiver_name: clip(plain(order.fullName) || "Customer", 80),
    receiver_email: clip(order.email || "", 80),
    receiver_address: clip(plain(order.address) || "Address", 250),
    pieces,
    tracking_no: "",
    weight,
    order_date: orderDate(),
    collection_amount: moneyAmount(order.total),
    product_description: clip(plain(productDescription) || "Order items", 500),
    special_instruction: clip(
      plain(
        ["Allow to open", order.notes?.trim()]
          .filter(Boolean)
          .join(" | "),
      ),
      500,
    ),
    order_id: clip(plain(order.orderId).replace(/\s+/g, "") || order.orderId, 50),
    api_vendor: clip(order.apiVendor, 50),
  };
}

export async function createRunCourierBooking(order: RunCourierOrderInput) {
  const setup = runCourierSetupError();
  if (setup) return { ok: false as const, status: 500, message: setup };

  const ready = orderReadyForRunCourier(order);
  if (ready) return { ok: false as const, status: 400, message: ready };

  if (!order.apiVendor?.trim()) {
    return {
      ok: false as const,
      status: 400,
      message: "Select a Run Courier vendor before booking.",
    };
  }

  try {
    const vendor = await resolveVendorForBooking(
      order.apiVendor,
      order.apiVendorTitle,
    );
    const cities = vendor?.bookingApiId
      ? await listCitiesByApiId(vendor.bookingApiId)
      : [];
    const tcs = isTcsRunCourierVendor(order.apiVendor, order.apiVendorTitle);
    const plain = (value: string) => (tcs ? withoutSpecialSymbols(value) : value);
    const destination = matchCityFromList(
      plain(order.city || ""),
      cities,
    );
    const origin = matchCityFromList(
      plain(env("RUN_COURIER_ORIGIN_CITY")),
      cities,
    );

    if (cities.length && !cities.some((c) => normalizeCityKey(c) === normalizeCityKey(destination))) {
      return {
        ok: false as const,
        status: 400,
        message: `Destination city "${order.city}" is not in this courier's city list. Pick a city from GetCitiesByApi for vendor ${order.apiVendor}.`,
      };
    }

    const payload = buildPayload(order, { destination, origin });
    const result = await runFetch("/API/CreateOrder.php", "POST", payload);
    const data =
      result.data &&
      typeof result.data === "object" &&
      !Array.isArray(result.data)
        ? (result.data as RunJson)
        : null;
    const tracking = pickTracking(data);
    const success = isSuccess(data, tracking);

    if (!success) {
      const errPayload =
        data ||
        (typeof result.data === "string" ? result.data : null);
      const base = errorMessage(
        errPayload,
        "Run Courier rejected this booking.",
      );
      const detail = ` (vendor ${payload.api_vendor}, city ${payload.destination}, service ${payload.service_type})`;
      return {
        ok: false as const,
        status: result.status === 401 ? 401 : 502,
        message: /city|service/i.test(base) ? `${base}${detail}` : base,
      };
    }

    return {
      ok: true as const,
      status: 200,
      consignmentNo: tracking,
      invoiceLink: pickInvoiceLink(data),
      portalOrderId: pickPortalOrderId(data),
      message:
        typeof data?.message === "string" && data.message
          ? data.message
          : `Order ${tracking} created successfully`,
    };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      ok: false as const,
      status: 502,
      message: aborted
        ? "Run Courier did not respond in time. Try again."
        : error instanceof Error
          ? error.message
          : "Could not reach Run Courier.",
    };
  }
}

/**
 * Run Courier booking client (portal.runcourier.com).
 * Auth key + client code from Api Setting in the merchant portal.
 *
 * Env:
 *   RUN_COURIER_BASE_URL     default https://portal.runcourier.com
 *   RUN_COURIER_AUTH_KEY     API auth key (UUID-style)
 *   RUN_COURIER_CLIENT_CODE  client code from the same portal page
 *   RUN_COURIER_ORIGIN_CITY  pickup city (lowercase preferred, e.g. islamabad)
 *   RUN_COURIER_SHIPPER_NAME optional sender name override
 *   RUN_COURIER_SHIPPER_PHONE optional sender phone
 *   RUN_COURIER_SHIPPER_ADDRESS optional sender address
 *   RUN_COURIER_PROFILE_ID   optional shipper profile id
 *   RUN_COURIER_SERVICE      optional service type label
 *   RUN_COURIER_WEIGHT_KG    default parcel weight (kg), default 0.5
 */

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
};

type RunJson = Record<string, unknown>;

function env(name: string) {
  return process.env[name]?.trim() || "";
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

function moneyInt(value: number, min = 0, max = 250000) {
  const n = Math.round(Number(value) || 0);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function normalizeCity(city?: string) {
  return clip((city || "").toLowerCase().replace(/\s+/g, " "), 80);
}

export function runCourierSetupError(): string {
  const missing: string[] = [];
  if (!env("RUN_COURIER_AUTH_KEY")) missing.push("RUN_COURIER_AUTH_KEY");
  if (!env("RUN_COURIER_CLIENT_CODE")) missing.push("RUN_COURIER_CLIENT_CODE");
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
  if ((order.city || "").trim().length < 3) {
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
  const keys = [
    "TrackingNumber",
    "trackingNumber",
    "tracking_number",
    "tracking_no",
    "TrackingNo",
    "CN",
    "cn",
    "consignmentNo",
    "consignment_no",
    "ConsignmentNo",
    "order_id",
    "OrderId",
    "orderId",
  ];
  for (const key of keys) {
    const value = data[key];
    if (value != null && String(value).trim()) return String(value).trim();
  }
  const nested = data.data;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return pickTracking(nested as RunJson);
  }
  return "";
}

function isSuccess(data: RunJson | null, tracking: string) {
  if (!tracking) return false;
  if (!data) return true;
  if (data.status === true || data.success === true) return true;
  const status = String(data.status ?? data.Status ?? data.code ?? "").trim();
  if (["1", "true", "success", "200", "0200"].includes(status.toLowerCase())) {
    return true;
  }
  if (data.error || data.Error) return false;
  return Boolean(tracking);
}

async function runFetch(path: string, body: URLSearchParams) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(`${runCourierBaseUrl()}${path}`, {
      method: "POST",
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    let data: RunJson | string | null = null;
    if (text) {
      try {
        data = JSON.parse(text) as RunJson;
      } catch {
        data = text.trim();
      }
    }
    return { ok: res.ok, status: res.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

function buildPayload(order: RunCourierOrderInput) {
  const items = (order.items || []).filter((item) => (item.qty || 0) > 0);
  const content = clip(
    items
      .map((item) => item.title || "")
      .filter(Boolean)
      .join(", ") || "Order items",
    200,
  );
  const pieces = Math.max(
    1,
    items.reduce((sum, item) => sum + Math.max(0, Math.round(Number(item.qty) || 0)), 0) ||
      1,
  );
  const weight = Math.max(
    0.5,
    Number(env("RUN_COURIER_WEIGHT_KG") || 0.5) || 0.5,
  );
  const remarks = clip(order.notes?.trim() || `Order ${order.orderId}`, 500);
  const shipperName = clip(
    env("RUN_COURIER_SHIPPER_NAME") || "Hilyah",
    80,
  );
  const shipperPhone = toPkMobile(env("RUN_COURIER_SHIPPER_PHONE"));
  const shipperAddress = clip(env("RUN_COURIER_SHIPPER_ADDRESS"), 200);

  const params = new URLSearchParams();
  params.set("AuthKey", env("RUN_COURIER_AUTH_KEY"));
  params.set("ClientCode", env("RUN_COURIER_CLIENT_CODE"));
  params.set("ConsigneeName", clip(order.fullName, 80));
  params.set("ConsigneeAddress", clip(order.address, 250));
  params.set("ConsigneeMobNo", toPkMobile(order.phone));
  params.set("ConsigneeMobile", toPkMobile(order.phone));
  if (order.email?.trim()) {
    params.set("ConsigneeEmail", clip(order.email, 80));
  }
  params.set("DestinationCityName", normalizeCity(order.city));
  params.set("DestinationCity", normalizeCity(order.city));
  params.set("OriginCityName", normalizeCity(env("RUN_COURIER_ORIGIN_CITY")));
  params.set("OriginCity", normalizeCity(env("RUN_COURIER_ORIGIN_CITY")));
  params.set("Pieces", String(pieces));
  params.set("Weight", String(weight));
  params.set("CODAmount", String(moneyInt(order.total)));
  params.set("CodAmount", String(moneyInt(order.total)));
  params.set("ProductDetails", content);
  params.set("ProductDetail", content);
  params.set("CustomerReferenceNo", clip(order.orderId, 50));
  params.set("OrderRefNo", clip(order.orderId, 50));
  params.set("SpecialInstruction", remarks);
  params.set("Remarks", remarks);
  params.set("fragile", "No");
  params.set("ShipperName", shipperName);
  if (shipperPhone.length === 11) params.set("ShipperPhone", shipperPhone);
  if (shipperAddress) params.set("ShipperAddress", shipperAddress);
  if (env("RUN_COURIER_PROFILE_ID")) {
    params.set("ProfileId", env("RUN_COURIER_PROFILE_ID"));
    params.set("ShipperId", env("RUN_COURIER_PROFILE_ID"));
  }
  if (env("RUN_COURIER_SERVICE")) {
    params.set("Service", env("RUN_COURIER_SERVICE"));
    params.set("ServiceType", env("RUN_COURIER_SERVICE"));
  }
  return params;
}

export async function createRunCourierBooking(order: RunCourierOrderInput) {
  const setup = runCourierSetupError();
  if (setup) return { ok: false as const, status: 500, message: setup };

  const ready = orderReadyForRunCourier(order);
  if (ready) return { ok: false as const, status: 400, message: ready };

  try {
    const payload = buildPayload(order);
    const result = await runFetch("/API/CreateOrder.php", payload);
    const data =
      result.data && typeof result.data === "object"
        ? (result.data as RunJson)
        : null;
    const tracking = pickTracking(data);
    const success = isSuccess(data, tracking);

    if (!success) {
      return {
        ok: false as const,
        status: result.status === 401 ? 401 : 502,
        message: errorMessage(
          data || result.data,
          "Run Courier rejected this booking.",
        ),
      };
    }

    return {
      ok: true as const,
      status: 200,
      consignmentNo: tracking,
      message:
        typeof data?.message === "string" && data.message
          ? data.message
          : "Booked on Run Courier",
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

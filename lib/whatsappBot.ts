/**
 * Calls the unofficial WhatsApp Web bot — same bot as the storefront.
 *
 * Env:
 *   WHATSAPP_BOT_URL
 *   WHATSAPP_BOT_SECRET
 */

export function normalizeWhatsAppPhone(phone?: string) {
  let digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith("3")) digits = `92${digits}`;
  return digits;
}

export type OrderConfirmationInput = {
  phone: string;
  fullName: string;
  orderId: string;
  total: number;
  productNames?: string[];
};

export function buildWhatsAppOrderMessage(input: OrderConfirmationInput) {
  const products =
    (input.productNames || []).map((n) => n.trim()).filter(Boolean).join(", ") ||
    "your items";

  return [
    `Assalam-o-Alaikum! 👋`,
    ``,
    `Hilyah se shopping karne ka bohat shukriya.`,
    ``,
    `Aap ka order ${products} = Rs ${input.total} receive ho gaya hai. `,
    ``,
    `Barah-e-karam apna order confirm karne ke liye `,
    ``,
    `*YES*`,
    ``,
    ` likh kar reply karein, taake hum aap ka parcel jald az jald dispatch kar sakein.`,
  ].join("\n");
}

async function sendWhatsAppText(phoneRaw: string, message: string) {
  const baseUrl = process.env.WHATSAPP_BOT_URL?.trim().replace(/\/$/, "");
  const secret = process.env.WHATSAPP_BOT_SECRET?.trim();

  if (!baseUrl || !secret) {
    return { sent: false, reason: "env_missing" as const, message };
  }

  const phone = normalizeWhatsAppPhone(phoneRaw);
  if (!phone || phone.length < 11) {
    return { sent: false, reason: "invalid_phone" as const, message };
  }

  const controller = new AbortController();
  const timeoutMs = Number(process.env.WHATSAPP_BOT_TIMEOUT_MS || 20000);
  const timer = setTimeout(
    () => controller.abort(),
    Number.isFinite(timeoutMs) && timeoutMs >= 5000 ? timeoutMs : 20000,
  );

  try {
    const res = await fetch(`${baseUrl}/send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ phone, message }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      reason?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        sent: false,
        reason: (data.reason || "api_error") as string,
        detail: `HTTP ${res.status}`,
        message,
      };
    }

    return { sent: true, reason: "ok" as const, message };
  } catch (error) {
    console.error("WhatsApp bot request failed:", error);
    const aborted =
      error instanceof Error &&
      (error.name === "AbortError" || /aborted/i.test(error.message));
    return {
      sent: false,
      reason: (aborted ? "bot_timeout" : "exception") as string,
      message,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendWhatsAppOrderConfirmation(
  input: OrderConfirmationInput,
) {
  return sendWhatsAppText(input.phone, buildWhatsAppOrderMessage(input));
}

export type TrackingWhatsAppInput = {
  phone: string;
  fullName: string;
  orderId: string;
  courier: string;
  trackingNo: string;
};

export function buildWhatsAppTrackingMessage(input: TrackingWhatsAppInput) {
  const courier = input.courier.trim() || "courier";
  const trackingNo = input.trackingNo.trim() || "—";

  return [
    `Assalam-o-Alaikum! 👋`,
    ``,
    `Hilyah se shopping karne ka shukriya.`,
    ``,
    `Aap ka order dispatch ho gaya hai.`,
    ``,
    `Courier: *${courier}*`,
    `Tracking number: *${trackingNo}*`,
    ``,
    `Is tracking number se aap apna parcel track kar sakte hain.`,
  ].join("\n");
}

export async function sendWhatsAppTracking(input: TrackingWhatsAppInput) {
  return sendWhatsAppText(input.phone, buildWhatsAppTrackingMessage(input));
}

/** Fields set when a courier CN is created so tracking WhatsApp can send later. */
export function trackingWhatsAppQueueFields() {
  return {
    trackingWhatsAppSent: false,
    trackingWhatsAppReason: "not_attempted",
    trackingWhatsAppMessage: "",
    trackingWhatsAppSentAt: null as Date | null,
    trackingWhatsAppAttempts: 0,
  };
}

/** Delay between auto sends (ms). Default ~75s to reduce ban risk. */
export function getWhatsAppSendDelayMs() {
  const raw = Number(process.env.WHATSAPP_SEND_DELAY_MS || 75000);
  if (!Number.isFinite(raw) || raw < 30000) return 75000;
  return Math.floor(raw);
}

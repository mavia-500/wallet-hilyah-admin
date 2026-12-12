import { normalizeWhatsAppPhone } from "@/lib/whatsappBot";

export type WhatsAppConfirmation = "pending" | "confirmed" | "cancelled";

/** Map customer reply text → confirmation status. */
export function classifyWhatsAppReply(text: string): WhatsAppConfirmation {
  const raw = String(text || "").trim().toLowerCase();
  if (!raw) return "pending";

  const compact = raw.replace(/[^a-z0-9]/gi, "");

  const yes = new Set([
    "yes",
    "y",
    "ok",
    "okay",
    "confirm",
    "confirmed",
    "haan",
    "han",
    "ha",
  ]);
  const no = new Set([
    "no",
    "n",
    "cancel",
    "cancelled",
    "canceled",
    "nahi",
    "nahin",
    "na",
  ]);

  if (yes.has(raw) || yes.has(compact)) return "confirmed";
  if (no.has(raw) || no.has(compact)) return "cancelled";
  return "pending";
}

/** Compare order phone to WhatsApp sender (last 10 digits). */
export function phonesMatch(orderPhone: string, senderPhone: string) {
  const a = normalizeWhatsAppPhone(orderPhone);
  const b = normalizeWhatsAppPhone(senderPhone);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.slice(-10) === b.slice(-10);
}

import dbConnect from "@/config/db";
import Orders from "@/models/order";
import {
  getWhatsAppSendDelayMs,
  sendWhatsAppOrderConfirmation,
} from "@/lib/whatsappBot";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 3;

type OrderLean = {
  orderId: string;
  fullName: string;
  phone: string;
  total: number;
  items?: Array<{ title?: string; qty?: number }>;
  whatsappAttempts?: number;
};

/** Only auto-send confirmation WhatsApp for orders still awaiting confirmation.
 * Manual orders are created as confirmed and must not get this message. */
const awaitingConfirmationFilter = {
  whatsappSent: { $ne: true },
  whatsappReason: { $nin: ["sending", "invalid_phone"] },
  $and: [
    {
      $or: [
        { confirmationStatus: "pending" },
        { confirmationStatus: { $exists: false } },
        { confirmationStatus: null },
        { confirmationStatus: "" },
      ],
    },
    {
      $or: [
        { whatsappAttempts: { $exists: false } },
        { whatsappAttempts: { $lt: MAX_ATTEMPTS } },
      ],
    },
  ],
};

async function countPending() {
  return Orders.countDocuments(awaitingConfirmationFilter);
}

export async function POST() {
  const delayMs = getWhatsAppSendDelayMs();

  try {
    await dbConnect();

    // Reclaim orders stuck in "sending" after a crashed/hung bot call.
    const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
    await Orders.updateMany(
      {
        whatsappSent: { $ne: true },
        whatsappReason: "sending",
        updatedAt: { $lt: staleBefore },
      },
      { $set: { whatsappReason: "bot_timeout" } },
    );

    // Claim one pending order so two admin tabs don't send the same message.
    // Skips confirmed/cancelled (e.g. manual orders) so they never get auto confirmation WA.
    const claimed = (await Orders.findOneAndUpdate(
      awaitingConfirmationFilter,
      {
        $set: { whatsappReason: "sending" },
        $inc: { whatsappAttempts: 1 },
      },
      { sort: { createdAt: 1 }, new: true },
    ).lean()) as OrderLean | null;

    if (!claimed) {
      const pending = await countPending();
      return NextResponse.json({
        ok: true,
        done: true,
        sent: false,
        reason: "none_pending",
        pending,
        delayMs,
      });
    }

    const productNames = (claimed.items || []).map(
      (item) => `${item.title || "item"} (Qty: ${item.qty || 1})`,
    );

    const wa = await sendWhatsAppOrderConfirmation({
      phone: claimed.phone,
      fullName: claimed.fullName,
      orderId: claimed.orderId,
      total: claimed.total,
      productNames,
    });

    await Orders.updateOne(
      { orderId: claimed.orderId },
      {
        $set: {
          whatsappSent: wa.sent,
          whatsappReason: wa.reason,
          whatsappMessage: wa.message || "",
          whatsappSentAt: wa.sent ? new Date() : null,
          ...(wa.sent
            ? {
                whatsappReply: "",
                whatsappRepliedAt: null,
                confirmationStatus: "pending",
                confirmationUpdatedAt: new Date(),
                whatsappConfirmation: "pending",
              }
            : {}),
        },
      },
    );

    const pending = await countPending();

    return NextResponse.json({
      ok: true,
      done: pending === 0,
      sent: wa.sent,
      reason: wa.reason,
      orderId: claimed.orderId,
      fullName: claimed.fullName,
      phone: claimed.phone,
      pending,
      delayMs,
      detail: "detail" in wa ? wa.detail : undefined,
    });
  } catch (error) {
    console.error("Admin WhatsApp send-next failed:", error);
    return NextResponse.json(
      {
        ok: false,
        done: false,
        sent: false,
        reason: "exception",
        pending: 0,
        delayMs,
      },
      { status: 500 },
    );
  }
}

export async function GET() {
  try {
    await dbConnect();
    const pending = await countPending();
    return NextResponse.json({
      ok: true,
      pending,
      delayMs: getWhatsAppSendDelayMs(),
      botConfigured: Boolean(
        process.env.WHATSAPP_BOT_URL?.trim() &&
          process.env.WHATSAPP_BOT_SECRET?.trim(),
      ),
    });
  } catch (error) {
    console.error("Admin WhatsApp status failed:", error);
    return NextResponse.json(
      { ok: false, pending: 0, delayMs: getWhatsAppSendDelayMs() },
      { status: 500 },
    );
  }
}

import dbConnect from "@/config/db";
import Orders from "@/models/order";
import {
  getWhatsAppSendDelayMs,
  sendWhatsAppTracking,
} from "@/lib/whatsappBot";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ATTEMPTS = 3;

type OrderLean = {
  orderId: string;
  fullName: string;
  phone: string;
  runCourierConsignmentNo?: string;
  runCourierVendorTitle?: string;
  runCourierVendor?: string;
  tcsConsignmentNo?: string;
};

function hasTrackingNumber() {
  return {
    $or: [
      {
        runCourierConsignmentNo: {
          $exists: true,
          $nin: [null, ""],
        },
      },
      {
        tcsConsignmentNo: {
          $exists: true,
          $nin: [null, ""],
        },
      },
    ],
  };
}

function pendingFilter() {
  return {
    trackingWhatsAppSent: { $ne: true },
    trackingWhatsAppReason: {
      $exists: true,
      $nin: ["", "sending", "invalid_phone"],
    },
    $and: [
      hasTrackingNumber(),
      {
        $or: [
          { trackingWhatsAppAttempts: { $exists: false } },
          { trackingWhatsAppAttempts: { $lt: MAX_ATTEMPTS } },
        ],
      },
    ],
  };
}

async function countPending() {
  return Orders.countDocuments(pendingFilter());
}

function trackingDetails(order: OrderLean) {
  const runCn = String(order.runCourierConsignmentNo || "").trim();
  if (runCn) {
    return {
      courier:
        String(order.runCourierVendorTitle || order.runCourierVendor || "").trim() ||
        "Run Courier",
      trackingNo: runCn,
    };
  }

  const tcsCn = String(order.tcsConsignmentNo || "").trim();
  return {
    courier: "TCS",
    trackingNo: tcsCn,
  };
}

export async function POST() {
  const delayMs = getWhatsAppSendDelayMs();

  try {
    await dbConnect();

    const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
    await Orders.updateMany(
      {
        trackingWhatsAppSent: { $ne: true },
        trackingWhatsAppReason: "sending",
        updatedAt: { $lt: staleBefore },
      },
      { $set: { trackingWhatsAppReason: "bot_timeout" } },
    );

    const claimed = (await Orders.findOneAndUpdate(
      pendingFilter(),
      {
        $set: { trackingWhatsAppReason: "sending" },
        $inc: { trackingWhatsAppAttempts: 1 },
      },
      { sort: { runCourierBookedAt: 1, tcsBookedAt: 1, createdAt: 1 }, new: true },
    ).lean()) as OrderLean | null;

    if (!claimed) {
      const pending = await countPending();
      return NextResponse.json({
        ok: true,
        done: true,
        sent: false,
        reason: "none_pending",
        kind: "tracking",
        pending,
        delayMs,
      });
    }

    const details = trackingDetails(claimed);
    if (!details.trackingNo) {
      await Orders.updateOne(
        { orderId: claimed.orderId },
        {
          $set: {
            trackingWhatsAppSent: false,
            trackingWhatsAppReason: "missing_tracking",
          },
        },
      );
      const pending = await countPending();
      return NextResponse.json({
        ok: true,
        done: pending === 0,
        sent: false,
        reason: "missing_tracking",
        kind: "tracking",
        orderId: claimed.orderId,
        pending,
        delayMs,
      });
    }

    const wa = await sendWhatsAppTracking({
      phone: claimed.phone,
      fullName: claimed.fullName,
      orderId: claimed.orderId,
      courier: details.courier,
      trackingNo: details.trackingNo,
    });

    await Orders.updateOne(
      { orderId: claimed.orderId },
      {
        $set: {
          trackingWhatsAppSent: wa.sent,
          trackingWhatsAppReason: wa.reason,
          trackingWhatsAppMessage: wa.message || "",
          trackingWhatsAppSentAt: wa.sent ? new Date() : null,
        },
      },
    );

    const pending = await countPending();

    return NextResponse.json({
      ok: true,
      done: pending === 0,
      sent: wa.sent,
      reason: wa.reason,
      kind: "tracking",
      orderId: claimed.orderId,
      fullName: claimed.fullName,
      phone: claimed.phone,
      trackingNo: details.trackingNo,
      courier: details.courier,
      pending,
      delayMs,
      detail: "detail" in wa ? wa.detail : undefined,
    });
  } catch (error) {
    console.error("Admin WhatsApp tracking send-next failed:", error);
    return NextResponse.json(
      {
        ok: false,
        done: false,
        sent: false,
        reason: "exception",
        kind: "tracking",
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
    console.error("Admin WhatsApp tracking status failed:", error);
    return NextResponse.json(
      { ok: false, pending: 0, delayMs: getWhatsAppSendDelayMs() },
      { status: 500 },
    );
  }
}

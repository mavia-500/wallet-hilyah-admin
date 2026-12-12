import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Orders from "@/models/order";
import { normalizeWhatsAppPhone } from "@/lib/whatsappBot";
import {
  classifyWhatsAppReply,
  phonesMatch,
} from "@/lib/whatsappReply";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AwaitingOrder = {
  orderId: string;
  phone: string;
  confirmationStatus?: string;
  whatsappReply?: string;
  whatsappSent?: boolean;
};

/**
 * POST /api/whatsapp/incoming
 * Called by the Oracle Baileys bot when a customer replies.
 * Body: { phone: string, message: string }
 * Auth: Authorization: Bearer <WHATSAPP_BOT_SECRET>
 *
 * Captures ONLY the first reply after a confirmation was sent
 * (whatsappSent + pending + no whatsappReply yet). Later chat is ignored.
 *
 * YES → confirmed | NO → cancelled | anything else → store reply, stay pending
 */
export async function POST(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const secret = process.env.WHATSAPP_BOT_SECRET?.trim() || "";

  if (!secret || !token || token !== secret) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { phone?: string; message?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const phone = normalizeWhatsAppPhone(String(body.phone || ""));
  const message = String(body.message || "").trim();
  if (!phone || phone.length < 10) {
    return NextResponse.json({ ok: false, error: "Invalid phone" }, { status: 400 });
  }
  if (!message) {
    return NextResponse.json({ ok: false, error: "Empty message" }, { status: 400 });
  }

  const classified = classifyWhatsAppReply(message);

  try {
    await dbConnect();

    // Only orders still waiting for their first confirmation reply.
    const candidates = (await Orders.find({
      whatsappSent: true,
      confirmationStatus: "pending",
      $or: [
        { whatsappReply: { $exists: false } },
        { whatsappReply: null },
        { whatsappReply: "" },
      ],
    })
      .sort({ whatsappSentAt: -1, createdAt: -1 })
      .limit(100)
      .select("orderId phone confirmationStatus whatsappReply whatsappSent")
      .lean()) as AwaitingOrder[];

    const match = candidates.find((o) => phonesMatch(o.phone, phone));
    if (!match) {
      return NextResponse.json({
        ok: true,
        matched: false,
        confirmation: classified,
        reason: "no_awaiting_confirmation",
      });
    }

    const now = new Date();
    const confirmationStatus =
      classified === "confirmed" || classified === "cancelled"
        ? classified
        : "pending";

    // Atomic claim: only wins if reply is still empty (first reply only).
    const updated = await Orders.findOneAndUpdate(
      {
        orderId: match.orderId,
        whatsappSent: true,
        confirmationStatus: "pending",
        $or: [
          { whatsappReply: { $exists: false } },
          { whatsappReply: null },
          { whatsappReply: "" },
        ],
      },
      {
        $set: {
          whatsappReply: message,
          whatsappRepliedAt: now,
          confirmationStatus,
          confirmationUpdatedAt: now,
          // Keep storefront field in sync (same Mongo).
          whatsappConfirmation: confirmationStatus,
        },
      },
      { new: true },
    ).lean();

    if (!updated) {
      return NextResponse.json({
        ok: true,
        matched: false,
        confirmation: classified,
        reason: "already_captured",
        orderId: match.orderId,
      });
    }

    return NextResponse.json({
      ok: true,
      matched: true,
      orderId: match.orderId,
      confirmation: confirmationStatus,
      reply: message,
    });
  } catch (error) {
    console.error("WhatsApp incoming reply failed:", error);
    return NextResponse.json(
      { ok: false, error: "Server error" },
      { status: 500 },
    );
  }
}

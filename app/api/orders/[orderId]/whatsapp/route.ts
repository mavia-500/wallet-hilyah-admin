import dbConnect from "@/config/db";
import Orders from "@/models/order";
import { sendWhatsAppOrderConfirmation } from "@/lib/whatsappBot";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

type OrderItem = {
  title?: string;
  qty?: number;
};

export async function POST(_req: Request, context: RouteContext) {
  try {
    const { orderId } = await context.params;
    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 },
      );
    }

    await dbConnect();

    const order = await Orders.findOne({ orderId }).lean();
    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    const productNames = ((order.items || []) as OrderItem[]).map(
      (item) => `${item.title || "item"} (Qty: ${item.qty || 1})`,
    );

    const wa = await sendWhatsAppOrderConfirmation({
      phone: order.phone,
      fullName: order.fullName,
      orderId: order.orderId,
      total: order.total,
      productNames,
    });

    const updated = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          whatsappSent: wa.sent,
          whatsappReason: wa.reason,
          whatsappMessage: wa.message || "",
          whatsappSentAt: wa.sent ? new Date() : order.whatsappSentAt || null,
          // Resend starts a new "await first reply" window.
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
        $inc: { whatsappAttempts: 1 },
      },
      { new: true },
    ).lean();

    if (!wa.sent) {
      return NextResponse.json(
        {
          message:
            wa.reason === "env_missing"
              ? "WhatsApp bot env missing in admin (.env.local)."
              : wa.reason === "invalid_phone"
                ? "Customer phone number is invalid for WhatsApp."
                : `WhatsApp send failed (${wa.reason}).`,
          reason: wa.reason,
          detail: "detail" in wa ? wa.detail : undefined,
          order: updated,
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      message: "WhatsApp confirmation sent.",
      reason: wa.reason,
      order: updated,
    });
  } catch (error) {
    console.error("Admin WhatsApp resend failed:", error);
    return NextResponse.json(
      { message: "Failed to send WhatsApp confirmation" },
      { status: 500 },
    );
  }
}

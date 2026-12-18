import dbConnect from "@/config/db";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

function isSentToCourier(order: {
  runCourierConsignmentNo?: string | null;
  tcsConsignmentNo?: string | null;
  manualCourierSent?: boolean | null;
}) {
  return Boolean(
    String(order.runCourierConsignmentNo || "").trim() ||
      String(order.tcsConsignmentNo || "").trim() ||
      order.manualCourierSent === true,
  );
}

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const { orderId } = await context.params;
    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 },
      );
    }

    const body = await req.json();
    if (typeof body?.packed !== "boolean") {
      return NextResponse.json(
        { message: "packed must be true or false" },
        { status: 400 },
      );
    }

    const packed = body.packed === true;

    await dbConnect();

    const existing = await Orders.findOne({ orderId })
      .select(
        "orderId runCourierConsignmentNo tcsConsignmentNo manualCourierSent packed",
      )
      .lean();

    if (!existing) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    if (!isSentToCourier(existing)) {
      return NextResponse.json(
        {
          message:
            "Packed status is only available after the order is sent to courier.",
        },
        { status: 400 },
      );
    }

    const order = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          packed,
          packedAt: packed ? new Date() : null,
        },
      },
      { new: true },
    ).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({
      message: packed ? "Marked as packed." : "Marked as not packed.",
      order,
    });
  } catch (error) {
    console.error("Failed to update packed status:", error);
    return NextResponse.json(
      { message: "Failed to update packed status" },
      { status: 500 },
    );
  }
}

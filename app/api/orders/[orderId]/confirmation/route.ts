import dbConnect from "@/config/db";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

const ALLOWED = new Set(["pending", "confirmed", "cancelled"]);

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
    const confirmationStatus = String(body?.confirmationStatus || "")
      .trim()
      .toLowerCase();

    if (!ALLOWED.has(confirmationStatus)) {
      return NextResponse.json(
        {
          message:
            "Confirmation status must be pending, confirmed, or cancelled",
        },
        { status: 400 },
      );
    }

    await dbConnect();

    const order = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          confirmationStatus,
          confirmationUpdatedAt: new Date(),
        },
      },
      { new: true },
    ).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({
      message: `Confirmation set to ${confirmationStatus}.`,
      order,
    });
  } catch (error) {
    console.error("Failed to update confirmation status:", error);
    return NextResponse.json(
      { message: "Failed to update confirmation status" },
      { status: 500 },
    );
  }
}

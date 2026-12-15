import dbConnect from "@/config/db";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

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
    if (typeof body?.sentToVendor !== "boolean") {
      return NextResponse.json(
        { message: "sentToVendor must be true or false" },
        { status: 400 },
      );
    }

    const sentToVendor = body.sentToVendor === true;

    await dbConnect();

    const order = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          sentToVendor,
          sentToVendorAt: sentToVendor ? new Date() : null,
        },
      },
      { new: true },
    ).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({
      message: sentToVendor
        ? "Marked as sent to vendor."
        : "Marked as not sent to vendor.",
      order,
    });
  } catch (error) {
    console.error("Failed to update vendor status:", error);
    return NextResponse.json(
      { message: "Failed to update vendor status" },
      { status: 500 },
    );
  }
}

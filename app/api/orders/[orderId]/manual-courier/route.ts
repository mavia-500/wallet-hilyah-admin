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
    if (typeof body?.manualCourierSent !== "boolean") {
      return NextResponse.json(
        { message: "manualCourierSent must be true or false" },
        { status: 400 },
      );
    }

    const manualCourierSent = body.manualCourierSent === true;
    const manualCourierCn = String(body?.manualCourierCn || "").trim();
    const manualCourierNote = String(body?.manualCourierNote || "").trim();

    await dbConnect();

    const existing = await Orders.findOne({ orderId })
      .select(
        "orderId runCourierConsignmentNo tcsConsignmentNo manualCourierSent",
      )
      .lean();

    if (!existing) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    const hasApiCourier = Boolean(
      String(existing.runCourierConsignmentNo || "").trim() ||
        String(existing.tcsConsignmentNo || "").trim(),
    );

    if (manualCourierSent && hasApiCourier) {
      return NextResponse.json(
        {
          message:
            "This order already has a Run Courier or TCS consignment number.",
        },
        { status: 400 },
      );
    }

    const order = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: manualCourierSent
          ? {
              manualCourierSent: true,
              manualCourierAt: new Date(),
              manualCourierCn,
              manualCourierNote,
            }
          : {
              manualCourierSent: false,
              manualCourierAt: null,
              manualCourierCn: "",
              manualCourierNote: "",
            },
      },
      { new: true },
    ).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({
      message: manualCourierSent
        ? "Marked as manually sent to courier."
        : "Removed manual courier mark.",
      order,
    });
  } catch (error) {
    console.error("Failed to update manual courier status:", error);
    return NextResponse.json(
      { message: "Failed to update manual courier status" },
      { status: 500 },
    );
  }
}

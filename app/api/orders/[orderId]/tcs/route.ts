import dbConnect from "@/config/db";
import { createTcsBooking } from "@/lib/tcs";
import { trackingWhatsAppQueueFields } from "@/lib/whatsappBot";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

type OrderItem = {
  title?: string;
  qty?: number;
  unit?: number;
  lineTotal?: number;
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

    const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
    const locked = await Orders.findOneAndUpdate(
      {
        orderId,
        $and: [
          {
            $or: [
              { tcsConsignmentNo: { $in: [null, ""] } },
              { tcsConsignmentNo: { $exists: false } },
            ],
          },
          {
            $or: [
              { tcsStatus: { $ne: "booking" } },
              { updatedAt: { $lt: staleBefore } },
            ],
          },
        ],
      },
      { $set: { tcsStatus: "booking", tcsMessage: "" } },
      { new: true },
    ).lean();

    if (!locked) {
      const existing = await Orders.findOne({ orderId }).lean();
      if (!existing) {
        return NextResponse.json(
          { message: "Order not found" },
          { status: 404 },
        );
      }
      if (existing.tcsConsignmentNo) {
        return NextResponse.json(
          {
            message: `Already sent to TCS. CN ${existing.tcsConsignmentNo}`,
            consignmentNo: existing.tcsConsignmentNo,
            order: existing,
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { message: "This order is already being sent to TCS." },
        { status: 409 },
      );
    }

    const result = await createTcsBooking({
      orderId: locked.orderId,
      fullName: locked.fullName,
      email: locked.email,
      phone: locked.phone,
      address: locked.address,
      city: locked.city,
      notes: locked.notes,
      items: (locked.items || []) as OrderItem[],
      subtotal: locked.subtotal,
      total: locked.total,
    });

    if (!result.ok) {
      await Orders.updateOne(
        { orderId },
        { $set: { tcsStatus: "failed", tcsMessage: result.message } },
      );
      return NextResponse.json(
        { message: result.message },
        { status: result.status },
      );
    }

    const order = await Orders.findOneAndUpdate(
      { orderId },
      {
        $set: {
          tcsConsignmentNo: result.consignmentNo,
          tcsBookedAt: new Date(),
          tcsStatus: "booked",
          tcsMessage: result.message,
          ...trackingWhatsAppQueueFields(),
        },
      },
      { new: true },
    ).lean();

    return NextResponse.json(
      {
        message: `Sent to TCS. CN ${result.consignmentNo}`,
        consignmentNo: result.consignmentNo,
        order,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to book TCS shipment:", error);
    return NextResponse.json(
      { message: "Failed to send this order to TCS" },
      { status: 500 },
    );
  }
}

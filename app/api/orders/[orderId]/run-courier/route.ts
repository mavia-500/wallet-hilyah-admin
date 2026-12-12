import dbConnect from "@/config/db";
import { createRunCourierBooking } from "@/lib/runCourier";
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
              { runCourierConsignmentNo: { $in: [null, ""] } },
              { runCourierConsignmentNo: { $exists: false } },
            ],
          },
          {
            $or: [
              { runCourierStatus: { $ne: "booking" } },
              { updatedAt: { $lt: staleBefore } },
            ],
          },
        ],
      },
      { $set: { runCourierStatus: "booking", runCourierMessage: "" } },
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
      if (existing.runCourierConsignmentNo) {
        return NextResponse.json(
          {
            message: `Already sent to Run Courier. CN ${existing.runCourierConsignmentNo}`,
            consignmentNo: existing.runCourierConsignmentNo,
            order: existing,
          },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { message: "This order is already being sent to Run Courier." },
        { status: 409 },
      );
    }

    const result = await createRunCourierBooking({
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
        {
          $set: {
            runCourierStatus: "failed",
            runCourierMessage: result.message,
          },
        },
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
          runCourierConsignmentNo: result.consignmentNo,
          runCourierBookedAt: new Date(),
          runCourierStatus: "booked",
          runCourierMessage: result.message,
        },
      },
      { new: true },
    ).lean();

    return NextResponse.json(
      {
        message: `Sent to Run Courier. CN ${result.consignmentNo}`,
        consignmentNo: result.consignmentNo,
        order,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to book Run Courier shipment:", error);
    return NextResponse.json(
      { message: "Failed to send this order to Run Courier" },
      { status: 500 },
    );
  }
}

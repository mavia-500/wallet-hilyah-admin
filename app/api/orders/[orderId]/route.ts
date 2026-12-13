import dbConnect from "@/config/db";
import { applyAddressCheckToOrder } from "@/lib/applyAddressCheck";
import { addressCheckFingerprint } from "@/lib/geminiAddressCheck";
import { parseOrderBody } from "@/lib/orderPayload";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

export async function GET(_req: Request, context: RouteContext) {
  try {
    const { orderId } = await context.params;

    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 },
      );
    }

    await dbConnect();

    let order = await Orders.findOne({ orderId }).lean();

    if (!order) {
      return NextResponse.json(
        { message: "Order not found" },
        { status: 404 },
      );
    }

    if (!order.addressCheckAt) {
      try {
        const applied = await applyAddressCheckToOrder(
          orderId,
          {
            fullName: order.fullName,
            phone: order.phone,
            address: order.address,
            city: order.city,
            province: order.province,
          },
          { force: true },
        );
        if (applied?.order) order = applied.order;
      } catch (error) {
        console.error("Address check on order fetch failed:", error);
      }
    }

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch order:", error);
    return NextResponse.json(
      { message: "Failed to fetch order" },
      { status: 500 },
    );
  }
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
    const parsed = parseOrderBody(body);

    if (parsed.error || !parsed.order) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }

    await dbConnect();

    let order = await Orders.findOneAndUpdate(
      { orderId },
      { $set: parsed.order },
      { new: true },
    ).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    const fingerprint = addressCheckFingerprint({
      fullName: order.fullName,
      phone: order.phone,
      address: order.address,
      city: order.city,
      province: order.province,
    });
    if (fingerprint !== String(order.addressCheckFingerprint || "")) {
      try {
        const applied = await applyAddressCheckToOrder(
          orderId,
          {
            fullName: order.fullName,
            phone: order.phone,
            address: order.address,
            city: order.city,
            province: order.province,
          },
          { force: true },
        );
        if (applied?.order) order = applied.order;
      } catch (error) {
        console.error("Address check on order update failed:", error);
      }
    }

    return NextResponse.json(
      { message: "Order updated", order },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed to update order:", error);
    return NextResponse.json(
      { message: "Failed to update order" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const { orderId } = await context.params;

    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 },
      );
    }

    await dbConnect();

    const order = await Orders.findOneAndDelete({ orderId }).lean();

    if (!order) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Order deleted" }, { status: 200 });
  } catch (error) {
    console.error("Failed to delete order:", error);
    return NextResponse.json(
      { message: "Failed to delete order" },
      { status: 500 },
    );
  }
}

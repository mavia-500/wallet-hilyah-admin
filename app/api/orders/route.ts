import dbConnect from "@/config/db";
import { applyAddressCheckToOrder } from "@/lib/applyAddressCheck";
import { createManualOrderId, parseOrderBody } from "@/lib/orderPayload";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    await dbConnect();

    const orders = await Orders.find({}).sort({ createdAt: -1 }).lean();

    return NextResponse.json({ orders }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch orders:", error);
    return NextResponse.json(
      { message: "Failed to fetch orders", orders: [] },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = parseOrderBody(body);

    if (parsed.error || !parsed.order) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }

    await dbConnect();

    let order = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const orderId = createManualOrderId();
      try {
        order = await Orders.create({
          orderId,
          ...parsed.order,
          emailed: false,
          whatsappSent: false,
          whatsappReason: "",
          whatsappMessage: "",
          whatsappSentAt: null,
          whatsappAttempts: 0,
          confirmationStatus: "confirmed",
          confirmationUpdatedAt: new Date(),
        });
        break;
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? Number((error as { code?: number }).code)
            : 0;
        if (code !== 11000) throw error;
      }
    }

    if (!order) {
      return NextResponse.json(
        { message: "Could not create a unique order ID. Try again." },
        { status: 500 },
      );
    }

    let created =
      order.toObject && typeof order.toObject === "function"
        ? order.toObject()
        : order;
    try {
      const applied = await applyAddressCheckToOrder(
        created.orderId,
        {
          fullName: created.fullName,
          phone: created.phone,
          address: created.address,
          city: created.city,
          province: created.province,
        },
        { force: true },
      );
      if (applied?.order) created = applied.order;
    } catch (error) {
      console.error("Address check on create failed:", error);
    }

    return NextResponse.json(
      {
        message: "Order created",
        order: created,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create order:", error);
    return NextResponse.json(
      { message: "Failed to create order" },
      { status: 500 },
    );
  }
}

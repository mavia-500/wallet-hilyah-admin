import dbConnect from "@/config/db";
import { applyAddressCheckToOrder } from "@/lib/applyAddressCheck";
import Orders from "@/models/order";
import { NextResponse } from "next/server";

type RouteContext = {
  params: Promise<{ orderId: string }>;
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
    const existing = await Orders.findOne({ orderId }).lean();
    if (!existing) {
      return NextResponse.json({ message: "Order not found" }, { status: 404 });
    }

    const applied = await applyAddressCheckToOrder(
      orderId,
      {
        fullName: existing.fullName,
        phone: existing.phone,
        address: existing.address,
        city: existing.city,
        province: existing.province,
      },
      { force: true },
    );

    return NextResponse.json({
      message: "Address checked",
      order: applied?.order || existing,
      addressCheck: applied?.result || null,
    });
  } catch (error) {
    console.error("Failed to check order address:", error);
    return NextResponse.json(
      { message: "Failed to check address" },
      { status: 500 },
    );
  }
}

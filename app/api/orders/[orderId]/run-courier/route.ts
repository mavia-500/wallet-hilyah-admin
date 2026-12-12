import dbConnect from "@/config/db";
import { bookRunCourierOrder } from "@/lib/bookRunCourierOrder";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ orderId: string }>;
};

export async function POST(req: Request, context: RouteContext) {
  try {
    const { orderId } = await context.params;
    if (!orderId) {
      return NextResponse.json(
        { message: "Order ID is required" },
        { status: 400 },
      );
    }

    let apiVendor = "";
    let apiVendorTitle = "";
    try {
      const body = (await req.json()) as {
        apiVendor?: string;
        apiVendorTitle?: string;
      };
      apiVendor = String(body.apiVendor || "").trim();
      apiVendorTitle = String(body.apiVendorTitle || "").trim();
    } catch {
      apiVendor = "";
    }

    await dbConnect();
    const result = await bookRunCourierOrder({
      orderId,
      apiVendor,
      apiVendorTitle,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          message: result.message,
          consignmentNo: result.consignmentNo,
          invoiceLink: result.invoiceLink,
          order: result.order,
        },
        { status: result.status },
      );
    }

    return NextResponse.json(
      {
        message: result.message,
        consignmentNo: result.consignmentNo,
        invoiceLink: result.invoiceLink || "",
        order: result.order,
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

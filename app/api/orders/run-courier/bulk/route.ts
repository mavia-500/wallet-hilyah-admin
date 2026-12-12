import dbConnect from "@/config/db";
import { bookRunCourierOrder } from "@/lib/bookRunCourierOrder";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BULK = 50;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      orderIds?: string[];
      apiVendor?: string;
      apiVendorTitle?: string;
    };

    const apiVendor = String(body.apiVendor || "").trim();
    const apiVendorTitle = String(body.apiVendorTitle || "").trim();
    const orderIds = Array.from(
      new Set(
        (body.orderIds || [])
          .map((id) => String(id || "").trim())
          .filter(Boolean),
      ),
    );

    if (!apiVendor) {
      return NextResponse.json(
        { message: "Select a Run Courier vendor before booking." },
        { status: 400 },
      );
    }

    if (!orderIds.length) {
      return NextResponse.json(
        { message: "Select at least one order to book." },
        { status: 400 },
      );
    }

    if (orderIds.length > MAX_BULK) {
      return NextResponse.json(
        { message: `You can book at most ${MAX_BULK} orders at once.` },
        { status: 400 },
      );
    }

    await dbConnect();

    const results: Array<{
      orderId: string;
      ok: boolean;
      message: string;
      consignmentNo?: string;
      invoiceLink?: string;
    }> = [];

    for (const orderId of orderIds) {
      const result = await bookRunCourierOrder({
        orderId,
        apiVendor,
        apiVendorTitle,
      });
      results.push({
        orderId,
        ok: result.ok,
        message: result.message,
        consignmentNo: result.consignmentNo,
        invoiceLink: result.invoiceLink,
      });
    }

    const booked = results.filter((row) => row.ok).length;
    const failed = results.length - booked;

    return NextResponse.json(
      {
        message: `Bulk booking finished: ${booked} booked, ${failed} failed.`,
        booked,
        failed,
        results,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Failed bulk Run Courier booking:", error);
    return NextResponse.json(
      { message: "Failed to bulk book Run Courier orders" },
      { status: 500 },
    );
  }
}

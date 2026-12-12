import dbConnect from "@/config/db";
import {
  buildOrderInvoicePdf,
  invoicePdfFileName,
  type InvoiceOrder,
} from "@/lib/buildOrderInvoicePdf";
import Orders from "@/models/order";
import JSZip from "jszip";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function asOrderIds(value: unknown) {
  if (!Array.isArray(value)) return [] as string[];
  return [
    ...new Set(
      value
        .map((entry) => String(entry || "").trim())
        .filter(Boolean),
    ),
  ].slice(0, 200);
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const orderIds = asOrderIds(
      body && typeof body === "object"
        ? (body as { orderIds?: unknown }).orderIds
        : [],
    );

    if (orderIds.length === 0) {
      return NextResponse.json(
        { message: "Select at least one order" },
        { status: 400 },
      );
    }

    await dbConnect();

    const orders = (await Orders.find({ orderId: { $in: orderIds } })
      .lean()) as InvoiceOrder[];

    if (orders.length === 0) {
      return NextResponse.json(
        { message: "No matching orders found" },
        { status: 404 },
      );
    }

    const byId = new Map(orders.map((order) => [order.orderId, order]));
    const zip = new JSZip();
    const usedNames = new Set<string>();
    let added = 0;
    const failures: string[] = [];

    for (const orderId of orderIds) {
      const order = byId.get(orderId);
      if (!order) {
        failures.push(orderId);
        continue;
      }
      try {
        const pdf = await buildOrderInvoicePdf(order);
        zip.file(invoicePdfFileName(order.orderId, usedNames), pdf);
        added += 1;
      } catch {
        failures.push(orderId);
      }
    }

    if (added === 0) {
      return NextResponse.json(
        {
          message: "Could not build any invoice PDFs",
          failures,
        },
        { status: 502 },
      );
    }

    const archive = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });

    const stamp = new Date().toISOString().slice(0, 10);
    const filename =
      orderIds.length === 1
        ? `order-invoice-${orderIds[0].slice(0, 24)}-${stamp}.zip`
        : `order-invoices-${orderIds.length}-orders-${stamp}.zip`;

    return new NextResponse(new Uint8Array(archive), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Invoice-Count": String(added),
        "X-Invoice-Failures": String(failures.length),
      },
    });
  } catch (error) {
    console.error("Failed to download order invoices:", error);
    return NextResponse.json(
      { message: "Failed to download invoice PDFs" },
      { status: 500 },
    );
  }
}

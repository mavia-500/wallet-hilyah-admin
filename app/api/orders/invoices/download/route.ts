import dbConnect from "@/config/db";
import {
  courierInvoiceFileName,
  fetchCourierInvoiceFile,
} from "@/lib/downloadCourierInvoices";
import Orders from "@/models/order";
import JSZip from "jszip";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CourierInvoiceOrder = {
  orderId: string;
  runCourierInvoiceLink?: string;
  runCourierConsignmentNo?: string;
  runCourierPortalOrderId?: string;
};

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
      .select(
        "orderId runCourierInvoiceLink runCourierConsignmentNo runCourierPortalOrderId",
      )
      .lean()) as CourierInvoiceOrder[];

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
    const skipped: string[] = [];

    for (const orderId of orderIds) {
      const order = byId.get(orderId);
      if (!order) {
        failures.push(orderId);
        continue;
      }

      const invoiceUrl = String(order.runCourierInvoiceLink || "").trim();
      if (!invoiceUrl) {
        skipped.push(orderId);
        continue;
      }

      try {
        const file = await fetchCourierInvoiceFile(invoiceUrl);
        zip.file(
          courierInvoiceFileName({
            orderId: order.orderId,
            consignmentNo: order.runCourierConsignmentNo,
            extension: file.extension,
            usedNames,
          }),
          file.bytes,
        );
        added += 1;
      } catch (error) {
        console.error(`Courier invoice download failed for ${orderId}:`, error);
        failures.push(orderId);
      }
    }

    if (added === 0) {
      const missingLinks = skipped.length > 0;
      return NextResponse.json(
        {
          message: missingLinks
            ? "None of the selected orders have a Run Courier invoice link. Book on Run Courier first, or open Invoice on each order."
            : "Could not download any courier invoices",
          failures,
          skipped,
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
        ? `courier-invoice-${orderIds[0].slice(0, 24)}-${stamp}.zip`
        : `courier-invoices-${added}-of-${orderIds.length}-${stamp}.zip`;

    return new NextResponse(new Uint8Array(archive), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Invoice-Count": String(added),
        "X-Invoice-Failures": String(failures.length),
        "X-Invoice-Skipped": String(skipped.length),
      },
    });
  } catch (error) {
    console.error("Failed to download courier invoices:", error);
    return NextResponse.json(
      { message: "Failed to download courier invoices" },
      { status: 500 },
    );
  }
}

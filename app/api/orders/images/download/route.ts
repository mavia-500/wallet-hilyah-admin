import dbConnect from "@/config/db";
import {
  orderImageFileName,
  uniqueOrderImages,
} from "@/lib/orderImage";
import Orders from "@/models/order";
import JSZip from "jszip";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OrderItem = {
  title?: string;
  image?: string;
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

    const orders = await Orders.find({ orderId: { $in: orderIds } })
      .select("orderId items")
      .lean();

    if (orders.length === 0) {
      return NextResponse.json(
        { message: "No matching orders found" },
        { status: 404 },
      );
    }

    const images = uniqueOrderImages(
      orders.flatMap((order) => (order.items || []) as OrderItem[]),
    );

    if (images.length === 0) {
      return NextResponse.json(
        { message: "No product images found on these orders" },
        { status: 404 },
      );
    }

    const zip = new JSZip();
    const usedNames = new Set<string>();
    let added = 0;
    const failures: string[] = [];

    for (const image of images) {
      try {
        const res = await fetch(image.src, {
          headers: { Accept: "image/*" },
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) {
          failures.push(image.title);
          continue;
        }
        const bytes = Buffer.from(await res.arrayBuffer());
        if (!bytes.length) {
          failures.push(image.title);
          continue;
        }
        zip.file(orderImageFileName(image, usedNames), bytes);
        added += 1;
      } catch {
        failures.push(image.title);
      }
    }

    if (added === 0) {
      return NextResponse.json(
        {
          message: "Could not download any product images",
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
        ? `order-images-${orderIds[0].slice(0, 24)}-${stamp}.zip`
        : `order-images-${orderIds.length}-orders-${stamp}.zip`;

    return new NextResponse(new Uint8Array(archive), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Image-Count": String(added),
        "X-Image-Failures": String(failures.length),
      },
    });
  } catch (error) {
    console.error("Failed to download order images:", error);
    return NextResponse.json(
      { message: "Failed to download product images" },
      { status: 500 },
    );
  }
}

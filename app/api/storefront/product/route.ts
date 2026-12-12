import { resolveStorefrontProduct } from "@/lib/storefrontProduct";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const url = searchParams.get("url") || "";
    const result = await resolveStorefrontProduct(url);

    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: 404 });
    }

    return NextResponse.json({ product: result.product });
  } catch (error) {
    console.error("Failed to resolve storefront product:", error);
    return NextResponse.json(
      { message: "Failed to fetch product from storefront" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const url =
      body && typeof body === "object"
        ? String((body as { url?: unknown }).url || "")
        : "";
    const result = await resolveStorefrontProduct(url);

    if (!result.ok) {
      return NextResponse.json({ message: result.message }, { status: 404 });
    }

    return NextResponse.json({ product: result.product });
  } catch (error) {
    console.error("Failed to resolve storefront product:", error);
    return NextResponse.json(
      { message: "Failed to fetch product from storefront" },
      { status: 500 },
    );
  }
}

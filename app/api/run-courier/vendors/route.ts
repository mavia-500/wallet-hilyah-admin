import { listRunCourierVendors } from "@/lib/runCourier";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await listRunCourierVendors();
    if (!result.ok) {
      return NextResponse.json(
        { message: result.message, vendors: [] },
        { status: result.status },
      );
    }
    return NextResponse.json({ vendors: result.vendors }, { status: 200 });
  } catch (error) {
    console.error("Failed to load Run Courier vendors:", error);
    return NextResponse.json(
      { message: "Failed to load Run Courier vendors", vendors: [] },
      { status: 500 },
    );
  }
}

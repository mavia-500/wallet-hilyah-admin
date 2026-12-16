import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Income, { INCOME_CATEGORIES } from "@/models/income";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function monthRange(month: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const mon = Number(match[2]);
  if (mon < 1 || mon > 12) return null;
  const start = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, mon, 1, 0, 0, 0, 0));
  return { start, end };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const month =
      searchParams.get("month") ||
      new Date().toISOString().slice(0, 7);

    const range = monthRange(month);
    if (!range) {
      return NextResponse.json({ message: "Invalid month" }, { status: 400 });
    }

    await dbConnect();

    const incomes = await Income.find({
      receivedAt: { $gte: range.start, $lt: range.end },
    })
      .sort({ receivedAt: -1, createdAt: -1 })
      .lean();

    return NextResponse.json({ month, incomes }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch income:", error);
    return NextResponse.json(
      { message: "Failed to fetch income", incomes: [] },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = String(body?.title || "").trim();
    const category = String(body?.category || "other").trim();
    const amount = Number(body?.amount);
    const notes = String(body?.notes || "").trim();
    const receivedAtRaw = body?.receivedAt;

    if (!title) {
      return NextResponse.json({ message: "Title is required" }, { status: 400 });
    }
    if (!INCOME_CATEGORIES.includes(category as (typeof INCOME_CATEGORIES)[number])) {
      return NextResponse.json({ message: "Invalid category" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json({ message: "Invalid amount" }, { status: 400 });
    }

    const receivedAt = receivedAtRaw ? new Date(receivedAtRaw) : new Date();
    if (Number.isNaN(receivedAt.getTime())) {
      return NextResponse.json({ message: "Invalid date" }, { status: 400 });
    }

    await dbConnect();

    const income = await Income.create({
      title,
      category,
      amount,
      receivedAt,
      notes,
    });

    return NextResponse.json(
      { message: "Income added.", income },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create income:", error);
    return NextResponse.json(
      { message: "Failed to create income" },
      { status: 500 },
    );
  }
}

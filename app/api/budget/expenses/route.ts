import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Expense, { EXPENSE_CATEGORIES } from "@/models/expense";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function monthRange(month: string) {
  // month = YYYY-MM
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

    const expenses = await Expense.find({
      spentAt: { $gte: range.start, $lt: range.end },
    })
      .sort({ spentAt: -1, createdAt: -1 })
      .lean();

    return NextResponse.json({ month, expenses }, { status: 200 });
  } catch (error) {
    console.error("Failed to fetch expenses:", error);
    return NextResponse.json(
      { message: "Failed to fetch expenses", expenses: [] },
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
    const spentAtRaw = body?.spentAt;

    if (!title) {
      return NextResponse.json({ message: "Title is required" }, { status: 400 });
    }
    if (!EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
      return NextResponse.json({ message: "Invalid category" }, { status: 400 });
    }
    if (!Number.isFinite(amount) || amount < 0) {
      return NextResponse.json({ message: "Invalid amount" }, { status: 400 });
    }

    const spentAt = spentAtRaw ? new Date(spentAtRaw) : new Date();
    if (Number.isNaN(spentAt.getTime())) {
      return NextResponse.json({ message: "Invalid date" }, { status: 400 });
    }

    await dbConnect();

    const expense = await Expense.create({
      title,
      category,
      amount,
      spentAt,
      notes,
    });

    return NextResponse.json(
      { message: "Expense added.", expense },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create expense:", error);
    return NextResponse.json(
      { message: "Failed to create expense" },
      { status: 500 },
    );
  }
}

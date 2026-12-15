import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Expense, { EXPENSE_CATEGORIES } from "@/models/expense";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Params) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ message: "Missing id" }, { status: 400 });
    }

    const body = await req.json();
    const updates: Record<string, unknown> = {};

    if (body?.title !== undefined) {
      const title = String(body.title || "").trim();
      if (!title) {
        return NextResponse.json({ message: "Title is required" }, { status: 400 });
      }
      updates.title = title;
    }

    if (body?.category !== undefined) {
      const category = String(body.category || "").trim();
      if (!EXPENSE_CATEGORIES.includes(category as (typeof EXPENSE_CATEGORIES)[number])) {
        return NextResponse.json({ message: "Invalid category" }, { status: 400 });
      }
      updates.category = category;
    }

    if (body?.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) {
        return NextResponse.json({ message: "Invalid amount" }, { status: 400 });
      }
      updates.amount = amount;
    }

    if (body?.spentAt !== undefined) {
      const spentAt = new Date(body.spentAt);
      if (Number.isNaN(spentAt.getTime())) {
        return NextResponse.json({ message: "Invalid date" }, { status: 400 });
      }
      updates.spentAt = spentAt;
    }

    if (body?.notes !== undefined) {
      updates.notes = String(body.notes || "").trim();
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ message: "Nothing to update" }, { status: 400 });
    }

    await dbConnect();

    const expense = await Expense.findByIdAndUpdate(id, { $set: updates }, {
      new: true,
    }).lean();

    if (!expense) {
      return NextResponse.json({ message: "Expense not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Expense updated.", expense });
  } catch (error) {
    console.error("Failed to update expense:", error);
    return NextResponse.json(
      { message: "Failed to update expense" },
      { status: 500 },
    );
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ message: "Missing id" }, { status: 400 });
    }

    await dbConnect();

    const expense = await Expense.findByIdAndDelete(id).lean();
    if (!expense) {
      return NextResponse.json({ message: "Expense not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Expense deleted." });
  } catch (error) {
    console.error("Failed to delete expense:", error);
    return NextResponse.json(
      { message: "Failed to delete expense" },
      { status: 500 },
    );
  }
}

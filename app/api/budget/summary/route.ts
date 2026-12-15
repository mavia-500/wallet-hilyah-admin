import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Expense from "@/models/expense";
import Orders from "@/models/order";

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

    const [orderAgg, expenseAgg] = await Promise.all([
      Orders.aggregate([
        {
          $match: {
            createdAt: { $gte: range.start, $lt: range.end },
          },
        },
        {
          $group: {
            _id: {
              $ifNull: ["$confirmationStatus", "pending"],
            },
            count: { $sum: 1 },
            total: { $sum: { $ifNull: ["$total", 0] } },
          },
        },
      ]),
      Expense.aggregate([
        {
          $match: {
            spentAt: { $gte: range.start, $lt: range.end },
          },
        },
        {
          $group: {
            _id: "$category",
            count: { $sum: 1 },
            total: { $sum: "$amount" },
          },
        },
      ]),
    ]);

    let confirmedRevenue = 0;
    let pendingRevenue = 0;
    let cancelledRevenue = 0;
    let confirmedCount = 0;
    let pendingCount = 0;
    let cancelledCount = 0;

    for (const row of orderAgg) {
      const status = String(row._id || "pending");
      const total = Number(row.total || 0);
      const count = Number(row.count || 0);
      if (status === "confirmed") {
        confirmedRevenue = total;
        confirmedCount = count;
      } else if (status === "cancelled") {
        cancelledRevenue = total;
        cancelledCount = count;
      } else {
        pendingRevenue += total;
        pendingCount += count;
      }
    }

    const orderRevenue = confirmedRevenue + pendingRevenue;
    const orderCount = confirmedCount + pendingCount;

    const byCategory = expenseAgg
      .map((row) => ({
        category: String(row._id || "other"),
        count: Number(row.count || 0),
        total: Number(row.total || 0),
      }))
      .sort((a, b) => b.total - a.total);

    const expensesTotal = byCategory.reduce((sum, row) => sum + row.total, 0);
    const expenseCount = byCategory.reduce((sum, row) => sum + row.count, 0);

    return NextResponse.json({
      month,
      orders: {
        revenue: orderRevenue,
        confirmedRevenue,
        pendingRevenue,
        cancelledRevenue,
        count: orderCount,
        confirmedCount,
        pendingCount,
        cancelledCount,
      },
      expenses: {
        total: expensesTotal,
        count: expenseCount,
        byCategory,
      },
      net: orderRevenue - expensesTotal,
    });
  } catch (error) {
    console.error("Failed to load budget summary:", error);
    return NextResponse.json(
      { message: "Failed to load budget summary" },
      { status: 500 },
    );
  }
}

import dbConnect from "@/config/db";
import { checkUncheckedOrders } from "@/lib/applyAddressCheck";
import { cronAuthorized } from "@/lib/cronAuth";
import { POST as sendWhatsAppNext } from "@/app/api/whatsapp/send-next/route";
import { POST as sendTrackingNext } from "@/app/api/whatsapp/send-tracking-next/route";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function readJson(res: Response) {
  return res.json().catch(() => ({}));
}

/**
 * Scheduled jobs for admin (no browser needed):
 * - Gemini address checks for new/unchecked orders, plus skipped retries after cooldown (max 2 — keep under bot 55s timeout)
 * - WhatsApp confirmation send-next (one)
 * - WhatsApp tracking send-next (one)
 *
 * Work is split by tick so each cron hit stays light:
 * even ticks → address + confirmation | odd ticks → tracking only
 */
export async function GET(req: Request) {
  if (!cronAuthorized(req)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await dbConnect();

    // Alternate heavy vs light work across 5-minute bot ticks.
    const tick = Math.floor(Date.now() / (5 * 60_000));
    const doAddressAndConfirm = tick % 2 === 0;

    let addressChecked: string[] = [];
    let confirmation: unknown = null;
    let tracking: unknown = null;

    if (doAddressAndConfirm) {
      try {
        addressChecked = await checkUncheckedOrders(2);
      } catch (error) {
        console.error("Cron address checks failed:", error);
      }
      try {
        confirmation = await readJson(await sendWhatsAppNext());
      } catch (error) {
        console.error("Cron WhatsApp confirmation failed:", error);
        confirmation = { ok: false, reason: "exception" };
      }
    } else {
      try {
        tracking = await readJson(await sendTrackingNext());
      } catch (error) {
        console.error("Cron WhatsApp tracking failed:", error);
        tracking = { ok: false, reason: "exception" };
      }
    }

    return NextResponse.json({
      ok: true,
      mode: doAddressAndConfirm ? "address_confirm" : "tracking",
      addressCheckedCount: addressChecked.length,
      addressChecked,
      confirmation,
      tracking,
      at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Cron jobs failed:", error);
    return NextResponse.json(
      { ok: false, message: "Cron jobs failed" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}

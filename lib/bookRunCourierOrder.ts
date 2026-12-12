import { createRunCourierBooking } from "@/lib/runCourier";
import { trackingWhatsAppQueueFields } from "@/lib/whatsappBot";
import Orders from "@/models/order";

type OrderItem = {
  title?: string;
  qty?: number;
  unit?: number;
  lineTotal?: number;
};

export async function bookRunCourierOrder(options: {
  orderId: string;
  apiVendor: string;
  apiVendorTitle?: string;
}) {
  const orderId = options.orderId.trim();
  const apiVendor = options.apiVendor.trim();
  const apiVendorTitle = (options.apiVendorTitle || "").trim();

  if (!orderId) {
    return { ok: false as const, status: 400, message: "Order ID is required" };
  }
  if (!apiVendor) {
    return {
      ok: false as const,
      status: 400,
      message: "Select a Run Courier vendor before booking.",
    };
  }

  const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
  const locked = await Orders.findOneAndUpdate(
    {
      orderId,
      $and: [
        {
          $or: [
            { runCourierConsignmentNo: { $in: [null, ""] } },
            { runCourierConsignmentNo: { $exists: false } },
          ],
        },
        {
          $or: [
            { runCourierStatus: { $ne: "booking" } },
            { updatedAt: { $lt: staleBefore } },
          ],
        },
      ],
    },
    { $set: { runCourierStatus: "booking", runCourierMessage: "" } },
    { new: true },
  ).lean();

  if (!locked) {
    const existing = await Orders.findOne({ orderId }).lean();
    if (!existing) {
      return { ok: false as const, status: 404, message: "Order not found" };
    }
    if (existing.runCourierConsignmentNo) {
      return {
        ok: false as const,
        status: 409,
        message: `Already sent to Run Courier. CN ${existing.runCourierConsignmentNo}`,
        consignmentNo: existing.runCourierConsignmentNo,
        invoiceLink: existing.runCourierInvoiceLink || "",
        order: existing,
      };
    }
    return {
      ok: false as const,
      status: 409,
      message: "This order is already being sent to Run Courier.",
    };
  }

  const result = await createRunCourierBooking({
    orderId: locked.orderId,
    fullName: locked.fullName,
    email: locked.email,
    phone: locked.phone,
    address: locked.address,
    city: locked.city,
    notes: locked.notes,
    items: (locked.items || []) as OrderItem[],
    subtotal: locked.subtotal,
    total: locked.total,
    apiVendor,
    apiVendorTitle,
  });

  if (!result.ok) {
    await Orders.updateOne(
      { orderId },
      {
        $set: {
          runCourierStatus: "failed",
          runCourierMessage: result.message,
        },
      },
    );
    return {
      ok: false as const,
      status: result.status,
      message: result.message,
    };
  }

  const order = await Orders.findOneAndUpdate(
    { orderId },
    {
      $set: {
        runCourierConsignmentNo: result.consignmentNo,
        runCourierBookedAt: new Date(),
        runCourierStatus: "booked",
        runCourierMessage: result.message,
        runCourierInvoiceLink: result.invoiceLink || "",
        runCourierPortalOrderId: result.portalOrderId || "",
        runCourierVendor: apiVendor,
        runCourierVendorTitle: apiVendorTitle || apiVendor,
        ...trackingWhatsAppQueueFields(),
      },
    },
    { new: true },
  ).lean();

  return {
    ok: true as const,
    status: 200,
    message: `Sent to Run Courier (${apiVendorTitle || apiVendor}). CN ${result.consignmentNo}`,
    consignmentNo: result.consignmentNo,
    invoiceLink: result.invoiceLink || "",
    order,
  };
}

import {
  addressCheckFingerprint,
  checkPakistanDeliveryAddress,
  type AddressCheckInput,
  type AddressCheckResult,
} from "@/lib/geminiAddressCheck";
import Orders from "@/models/order";

export function addressCheckFields(result: AddressCheckResult, fingerprint: string) {
  return {
    addressCheckStatus: result.status,
    addressCheckMessage: result.message,
    addressCheckReasons: result.reasons,
    addressCheckSuggestion: result.suggestion,
    addressCheckCitySpellingIncorrect: result.citySpellingIncorrect,
    addressCheckCorrectedCity: result.correctedCity,
    addressCheckAt: result.checkedAt,
    addressCheckFingerprint: fingerprint,
  };
}

export async function applyAddressCheckToOrder(
  orderId: string,
  input: AddressCheckInput,
  options?: { force?: boolean; existingFingerprint?: string | null },
) {
  const fingerprint = addressCheckFingerprint(input);
  if (
    !options?.force &&
    options?.existingFingerprint &&
    options.existingFingerprint === fingerprint
  ) {
    return null;
  }

  const result = await checkPakistanDeliveryAddress(input);
  const fields = addressCheckFields(result, fingerprint);

  const order = await Orders.findOneAndUpdate(
    { orderId },
    { $set: fields },
    { new: true },
  ).lean();

  return { result, order, fields };
}

/** Wait before retrying a Gemini "skipped" check so cron does not hammer failures. */
const SKIPPED_RETRY_COOLDOWN_MS = 20 * 60 * 1000;

export async function checkUncheckedOrders(limit = 5) {
  const skippedRetryBefore = new Date(Date.now() - SKIPPED_RETRY_COOLDOWN_MS);

  const pending = await Orders.find({
    $or: [
      { addressCheckAt: null },
      { addressCheckAt: { $exists: false } },
      { addressCheckStatus: { $in: ["", null] } },
      {
        addressCheckStatus: "skipped",
        $or: [
          { addressCheckAt: null },
          { addressCheckAt: { $exists: false } },
          { addressCheckAt: { $lte: skippedRetryBefore } },
        ],
      },
    ],
  })
    .sort({ createdAt: -1 })
    .limit(Math.max(1, Math.min(limit, 10)))
    .select(
      "orderId fullName phone address city province addressCheckFingerprint",
    )
    .lean();

  const updated: string[] = [];
  for (const order of pending) {
    const orderId = String(order.orderId || "");
    if (!orderId) continue;
    try {
      await applyAddressCheckToOrder(
        orderId,
        {
          fullName: order.fullName,
          phone: order.phone,
          address: order.address,
          city: order.city,
          province: order.province,
        },
        { force: true },
      );
      updated.push(orderId);
    } catch (error) {
      console.error(`Address check failed for ${orderId}:`, error);
    }
  }
  return updated;
}

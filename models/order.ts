import { model, models, Document, Schema, type Model } from "mongoose";

interface OrderItem {
  id?: number | string;
  title: string;
  image?: string;
  color?: string;
  qty: number;
  unit: number;
  lineTotal: number;
}

export interface OrderDocument extends Document {
  orderId: string;
  fullName: string;
  email?: string;
  phone: string;
  address: string;
  province?: string;
  city?: string;
  notes?: string;
  items: OrderItem[];
  subtotal: number;
  delivery: number;
  total: number;
  emailed: boolean;
  whatsappSent: boolean;
  whatsappReason?: string;
  whatsappMessage?: string;
  whatsappSentAt?: Date | null;
  whatsappAttempts?: number;
  /** First customer reply after confirmation (empty until captured). */
  whatsappReply?: string;
  whatsappRepliedAt?: Date | null;
  /** Queued when a courier CN is created; sent one-by-one like confirmations. */
  trackingWhatsAppSent?: boolean;
  trackingWhatsAppReason?: string;
  trackingWhatsAppMessage?: string;
  trackingWhatsAppSentAt?: Date | null;
  trackingWhatsAppAttempts?: number;
  confirmationStatus?: "pending" | "confirmed" | "cancelled";
  confirmationUpdatedAt?: Date | null;
  /** Manual flag: order details sent to product vendor/supplier. */
  sentToVendor?: boolean;
  sentToVendorAt?: Date | null;
  /** Manual flag: parcel packed (only meaningful once sent to courier). */
  packed?: boolean;
  packedAt?: Date | null;
  /** Manually marked as sent to courier (outside Run/TCS booking). */
  manualCourierSent?: boolean;
  manualCourierAt?: Date | null;
  manualCourierCn?: string;
  manualCourierNote?: string;
  tcsConsignmentNo?: string;
  tcsBookedAt?: Date | null;
  tcsStatus?: string;
  tcsMessage?: string;
  runCourierConsignmentNo?: string;
  runCourierBookedAt?: Date | null;
  runCourierStatus?: string;
  runCourierMessage?: string;
  runCourierInvoiceLink?: string;
  runCourierPortalOrderId?: string;
  runCourierVendor?: string;
  runCourierVendorTitle?: string;
  /** Gemini soft warning for courier delivery address quality. */
  addressCheckStatus?: "ok" | "warning" | "bad" | "skipped" | "";
  addressCheckMessage?: string;
  addressCheckReasons?: string[];
  addressCheckSuggestion?: string;
  addressCheckCitySpellingIncorrect?: boolean;
  addressCheckCorrectedCity?: string;
  addressCheckAt?: Date | null;
  addressCheckFingerprint?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const orderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true },
    fullName: { type: String, required: true },
    email: { type: String },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    province: { type: String },
    city: { type: String },
    notes: { type: String },
    items: { type: Array, default: [] },
    subtotal: { type: Number, required: true },
    delivery: { type: Number, required: true },
    total: { type: Number, required: true },
    emailed: { type: Boolean, default: false },
    whatsappSent: { type: Boolean, default: false },
    whatsappReason: { type: String, default: "" },
    whatsappMessage: { type: String, default: "" },
    whatsappSentAt: { type: Date, default: null },
    whatsappAttempts: { type: Number, default: 0 },
    whatsappReply: { type: String, default: "" },
    whatsappRepliedAt: { type: Date, default: null },
    trackingWhatsAppSent: { type: Boolean, default: false },
    trackingWhatsAppReason: { type: String, default: "" },
    trackingWhatsAppMessage: { type: String, default: "" },
    trackingWhatsAppSentAt: { type: Date, default: null },
    trackingWhatsAppAttempts: { type: Number, default: 0 },
    confirmationStatus: {
      type: String,
      enum: ["pending", "confirmed", "cancelled"],
      default: "pending",
    },
    confirmationUpdatedAt: { type: Date, default: null },
    sentToVendor: { type: Boolean, default: false },
    sentToVendorAt: { type: Date, default: null },
    packed: { type: Boolean, default: false },
    packedAt: { type: Date, default: null },
    manualCourierSent: { type: Boolean, default: false },
    manualCourierAt: { type: Date, default: null },
    manualCourierCn: { type: String, default: "" },
    manualCourierNote: { type: String, default: "" },
    tcsConsignmentNo: { type: String, default: "" },
    tcsBookedAt: { type: Date, default: null },
    tcsStatus: { type: String, default: "" },
    tcsMessage: { type: String, default: "" },
    runCourierConsignmentNo: { type: String, default: "" },
    runCourierBookedAt: { type: Date, default: null },
    runCourierStatus: { type: String, default: "" },
    runCourierMessage: { type: String, default: "" },
    runCourierInvoiceLink: { type: String, default: "" },
    runCourierPortalOrderId: { type: String, default: "" },
    runCourierVendor: { type: String, default: "" },
    runCourierVendorTitle: { type: String, default: "" },
    addressCheckStatus: { type: String, default: "" },
    addressCheckMessage: { type: String, default: "" },
    addressCheckReasons: { type: [String], default: [] },
    addressCheckSuggestion: { type: String, default: "" },
    addressCheckCitySpellingIncorrect: { type: Boolean, default: false },
    addressCheckCorrectedCity: { type: String, default: "" },
    addressCheckAt: { type: Date, default: null },
    addressCheckFingerprint: { type: String, default: "" },
  },
  { timestamps: true },
);

const extraPaths = {
  whatsappReply: { type: String, default: "" },
  whatsappRepliedAt: { type: Date, default: null },
  trackingWhatsAppSent: { type: Boolean, default: false },
  trackingWhatsAppReason: { type: String, default: "" },
  trackingWhatsAppMessage: { type: String, default: "" },
  trackingWhatsAppSentAt: { type: Date, default: null },
  trackingWhatsAppAttempts: { type: Number, default: 0 },
  confirmationStatus: {
    type: String,
    enum: ["pending", "confirmed", "cancelled"],
    default: "pending",
  },
  confirmationUpdatedAt: { type: Date, default: null },
  sentToVendor: { type: Boolean, default: false },
  sentToVendorAt: { type: Date, default: null },
  packed: { type: Boolean, default: false },
  packedAt: { type: Date, default: null },
  manualCourierSent: { type: Boolean, default: false },
  manualCourierAt: { type: Date, default: null },
  manualCourierCn: { type: String, default: "" },
  manualCourierNote: { type: String, default: "" },
  tcsConsignmentNo: { type: String, default: "" },
  tcsBookedAt: { type: Date, default: null },
  tcsStatus: { type: String, default: "" },
  tcsMessage: { type: String, default: "" },
  runCourierConsignmentNo: { type: String, default: "" },
  runCourierBookedAt: { type: Date, default: null },
  runCourierStatus: { type: String, default: "" },
  runCourierMessage: { type: String, default: "" },
  runCourierInvoiceLink: { type: String, default: "" },
  runCourierPortalOrderId: { type: String, default: "" },
  runCourierVendor: { type: String, default: "" },
  runCourierVendorTitle: { type: String, default: "" },
  addressCheckStatus: { type: String, default: "" },
  addressCheckMessage: { type: String, default: "" },
  addressCheckReasons: { type: [String], default: [] },
  addressCheckSuggestion: { type: String, default: "" },
  addressCheckCitySpellingIncorrect: { type: Boolean, default: false },
  addressCheckCorrectedCity: { type: String, default: "" },
  addressCheckAt: { type: Date, default: null },
  addressCheckFingerprint: { type: String, default: "" },
};

if (models.orders) {
  for (const [key, definition] of Object.entries(extraPaths)) {
    if (!models.orders.schema.path(key)) {
      models.orders.schema.add({ [key]: definition });
    }
  }
}

const Orders: Model<OrderDocument> =
  (models.orders as Model<OrderDocument> | undefined) ||
  model<OrderDocument>("orders", orderSchema);

export default Orders;

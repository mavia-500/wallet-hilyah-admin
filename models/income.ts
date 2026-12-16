import { model, models, Schema, Document, type Model } from "mongoose";

export const INCOME_CATEGORIES = [
  "sales",
  "refund",
  "investment",
  "commission",
  "other",
] as const;

export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];

export interface IncomeDocument extends Document {
  title: string;
  category: IncomeCategory;
  amount: number;
  receivedAt: Date;
  notes?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const incomeSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: INCOME_CATEGORIES,
      required: true,
      default: "other",
    },
    amount: { type: Number, required: true, min: 0 },
    receivedAt: { type: Date, required: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true },
);

incomeSchema.index({ receivedAt: -1 });
incomeSchema.index({ category: 1, receivedAt: -1 });

const Income: Model<IncomeDocument> =
  (models.Income as Model<IncomeDocument> | undefined) ||
  model<IncomeDocument>("Income", incomeSchema);

export default Income;

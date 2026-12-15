import { model, models, Schema, Document, type Model } from "mongoose";

export const EXPENSE_CATEGORIES = [
  "ads",
  "packaging",
  "materials",
  "shipping",
  "salary",
  "rent",
  "utilities",
  "other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface ExpenseDocument extends Document {
  title: string;
  category: ExpenseCategory;
  amount: number;
  spentAt: Date;
  notes?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const expenseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
      default: "other",
    },
    amount: { type: Number, required: true, min: 0 },
    spentAt: { type: Date, required: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true },
);

expenseSchema.index({ spentAt: -1 });
expenseSchema.index({ category: 1, spentAt: -1 });

const Expense: Model<ExpenseDocument> =
  (models.Expense as Model<ExpenseDocument> | undefined) ||
  model<ExpenseDocument>("Expense", expenseSchema);

export default Expense;

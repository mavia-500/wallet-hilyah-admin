import { model, models, Schema, Document, type Model } from "mongoose";

export interface IAdmin extends Document {
  name: string;
  email: string;
  password: string;
  role: "superadmin" | "manager";
}

const AdminSchema = new Schema(
  {
    email: {
      type: String,
      required: [true, "please provide email"],
    },
    password: {
      type: String,
      required: [true, "please provide password"],
    },
  },
  { timestamps: true },
);

const Admin: Model<IAdmin> =
  (models.Admin as Model<IAdmin> | undefined) ||
  model<IAdmin>("Admin", AdminSchema);

export default Admin;

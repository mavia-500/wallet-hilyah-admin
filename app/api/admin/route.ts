import { NextResponse } from "next/server";
import dbConnect from "@/config/db";
import Admin from "@/models/admin";
import jwt from "jsonwebtoken";

export async function POST(req: Request) {
  try {
    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 },
      );
    }

    await dbConnect();

    try {
      const admin = await Admin.findOne({ email });

      if (!admin) {
        return NextResponse.json(
          { error: "Please Enter the correct password" },
          { status: 401 },
        );
      }

      const isPasswordValid = admin.password === password;
      if (!isPasswordValid) {
        return NextResponse.json(
          { error: "Please Enter the correct password" },
          { status: 401 },
        );
      }

      const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key";
      const token = jwt.sign(
        { id: admin._id, email: admin.email, role: "admin" },
        JWT_SECRET,
        { expiresIn: "3h" },
      );

      return NextResponse.json(
        {
          message: "Login successful",
          token,
          admin: {
            id: admin._id,
            email: admin.email,
          },
        },
        { status: 200 },
      );
    } catch (dbError) {
      console.error("Database query error during sign-in:", dbError);
      return NextResponse.json(
        { error: "Internal server error during authentication" },
        { status: 500 },
      );
    }
  } catch (error) {
    console.error("Error parsing request body:", error);
    return NextResponse.json(
      { error: "Invalid request body format" },
      { status: 400 },
    );
  }
}

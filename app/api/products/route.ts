import dbConnect from "@/config/db";
import Products from "@/models/products";
import { NextResponse } from "next/server";

export const POST = async (req: Request) => {
  try {
    const {
      name,
      description,
      category,
      color,
      price,
      discountedPrice,
    } = await req.json();

    if (!name || !description || !category || !color || !price) {
      return NextResponse.json(
        { message: "all the fields are required" },
        { status: 400 },
      );
    }

    if (Number(discountedPrice) > Number(price)) {
      return NextResponse.json(
        { message: "Discounted price must be less than actual price" },
        { status: 400 },
      );
    }

    await dbConnect();

    await Products.create({
      name,
      description,
      category,
      color,
      price,
      discountedPrice,
    });

    return NextResponse.json(
      { message: "product created successfully" },
      { status: 200 },
    );
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { message: "Failed to create product" },
      { status: 500 },
    );
  }
};

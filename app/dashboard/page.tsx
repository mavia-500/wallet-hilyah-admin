"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { jwtDecode } from "jwt-decode";

interface DecodedToken {
  id: string;
  email: string;
  role: string;
  exp: number;
  iat: number;
}

interface FormData {
  name: string;
  description: string;
  category: string;
  images: File[];
  color: string;
  price: number;
  discountedPrice: number;
}

interface ApiResponse {
  success?: boolean;
  message: string;
}

const emptyForm: FormData = {
  name: "",
  description: "",
  category: "cardholder",
  images: [],
  color: "",
  price: 0,
  discountedPrice: 0,
};

export default function AdminDashboard() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [message, setMessage] = useState<ApiResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("adminToken");

    if (!token) {
      router.push("/");
      return;
    }

    try {
      const decoded = jwtDecode<DecodedToken>(token);

      if (
        decoded &&
        decoded.role === "admin" &&
        decoded.exp * 1000 > Date.now()
      ) {
        setIsAdmin(true);
        setAdminEmail(decoded.email);
      } else {
        localStorage.removeItem("adminToken");
        router.push("/");
      }
    } catch (error) {
      console.error("Invalid token:", error);
      localStorage.removeItem("adminToken");
      router.push("/");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem("adminToken");
    router.push("/");
  };

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = e.target;
    if (name === "images") {
      const files = (e.target as HTMLInputElement).files;
      if (files && files.length > 10) {
        alert("You can upload up to 10 images only.");
        (e.target as HTMLInputElement).value = "";
        return;
      }
      return;
    }

    setFormData({
      ...formData,
      [name]:
        name === "price" || name === "discountedPrice" ? Number(value) : value,
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      setMessage(data);

      if (res.ok) {
        setFormData(emptyForm);
      }
    } catch (error) {
      console.error(error);
      setMessage({ message: "Failed to create product" });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        Loading admin dashboard...
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="min-h-screen p-6">
      <div className="mx-auto mb-6 flex max-w-md flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Hilyah Admin</h1>
          <p className="text-sm text-[var(--muted)]">{adminEmail}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard"
            className="rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm text-[var(--accent)]"
          >
            Products
          </Link>
          <Link
            href="/orders"
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
          >
            Orders
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
          >
            Log out
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mx-auto w-full max-w-md space-y-4 rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-sm"
      >
        <h2 className="text-center text-xl font-bold">Upload Product</h2>

        <input
          type="text"
          name="name"
          placeholder="Product Name"
          className="h-10 w-full rounded-lg border border-[var(--line)] p-2"
          required
          value={formData.name}
          onChange={handleChange}
        />

        <textarea
          name="description"
          placeholder="Description"
          className="h-20 w-full rounded-lg border border-[var(--line)] p-2"
          required
          value={formData.description}
          onChange={handleChange}
        />

        <div>
          <label className="mb-1 block text-sm">Category</label>
          <select
            name="category"
            className="w-full rounded-lg border border-[var(--line)] p-2"
            value={formData.category}
            onChange={handleChange}
          >
            <option value="cardholder">Card Holder</option>
            <option value="bifold">Bifold</option>
            <option value="trifold">Trifold</option>
            <option value="longwallet">Traveller Wallet</option>
          </select>
        </div>

        <input
          type="file"
          name="images"
          accept="image/*"
          multiple
          className="w-full rounded-lg border border-[var(--line)] p-1"
          onChange={handleChange}
        />

        <input
          type="text"
          name="color"
          placeholder="Enter the color"
          className="h-10 w-full rounded-lg border border-[var(--line)] p-1"
          value={formData.color}
          onChange={handleChange}
          required
        />

        <input
          type="number"
          name="price"
          placeholder="Price"
          className="h-10 w-full rounded-lg border border-[var(--line)] p-2"
          required
          value={formData.price}
          onChange={handleChange}
        />

        <input
          type="number"
          name="discountedPrice"
          placeholder="Discounted Price"
          className="h-10 w-full rounded-lg border border-[var(--line)] p-2"
          value={formData.discountedPrice}
          onChange={handleChange}
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-[var(--accent)] py-2 text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {submitting ? "Saving..." : "Submit"}
        </button>

        {message ? (
          <p className="rounded-md border border-[var(--success)] bg-[var(--success-soft)] px-4 py-2 text-sm font-medium text-[var(--success)]">
            {message.message}
          </p>
        ) : null}
      </form>
    </div>
  );
}

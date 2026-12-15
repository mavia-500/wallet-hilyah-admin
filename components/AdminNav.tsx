"use client";

import Link from "next/link";

export type AdminNavActive = "products" | "orders" | "budget";

type AdminNavProps = {
  email: string;
  active: AdminNavActive;
  onLogout: () => void;
  maxWidthClassName?: string;
};

function navClass(isActive: boolean) {
  return isActive
    ? "rounded-lg border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm text-[var(--accent)]"
    : "rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]";
}

export default function AdminNav({
  email,
  active,
  onLogout,
  maxWidthClassName = "max-w-5xl",
}: AdminNavProps) {
  return (
    <div
      className={`mx-auto mb-6 flex ${maxWidthClassName} flex-wrap items-center justify-between gap-3`}
    >
      <div>
        <h1 className="text-lg font-semibold">Hilyah Admin</h1>
        <p className="text-sm text-[var(--muted)]">{email}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/dashboard" className={navClass(active === "products")}>
          Products
        </Link>
        <Link href="/orders" className={navClass(active === "orders")}>
          Orders
        </Link>
        <Link href="/budget" className={navClass(active === "budget")}>
          Budget
        </Link>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-hover)]"
        >
          Log out
        </button>
      </div>
    </div>
  );
}

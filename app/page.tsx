"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (res.ok && data.token) {
        localStorage.setItem("adminToken", data.token);
        router.push("/dashboard");
        return;
      }

      setMessage(data.error || "Login failed");
    } catch (error) {
      console.error(error);
      setMessage("Could not reach the server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl border border-[var(--line)] bg-[var(--surface)] p-8 shadow-sm"
      >
        <h1 className="mb-1 text-center text-2xl font-bold">Hilyah Admin</h1>
        <p className="mb-6 text-center text-sm text-[var(--muted)]">
          Sign in to manage products
        </p>

        <input
          type="email"
          placeholder="Email"
          className="mb-4 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-4 py-2"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          className="mb-4 w-full rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-4 py-2"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-[var(--accent)] py-2 text-white transition hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>

        {message && (
          <p className="mt-4 text-center text-sm text-[var(--danger)]">{message}</p>
        )}
      </form>
    </div>
  );
}

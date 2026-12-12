export async function downloadOrderImagesZip(orderIds: string[]) {
  const ids = [
    ...new Set(orderIds.map((id) => String(id || "").trim()).filter(Boolean)),
  ];
  if (ids.length === 0) {
    return { ok: false as const, message: "Select at least one order" };
  }

  const res = await fetch("/api/orders/images/download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderIds: ids }),
  });

  const contentType = res.headers.get("content-type") || "";
  if (!res.ok || !contentType.includes("application/zip")) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    return {
      ok: false as const,
      message: data.message || "Failed to download product images",
    };
  }

  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename = match?.[1] || `order-images-${ids.length}.zip`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  const count = Number(res.headers.get("x-image-count") || 0);
  return {
    ok: true as const,
    count: Number.isFinite(count) ? count : 0,
    filename,
  };
}

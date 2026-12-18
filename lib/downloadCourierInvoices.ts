function safeFilePart(value: string) {
  return String(value || "")
    .trim()
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
}

export function courierInvoiceFileName(input: {
  orderId: string;
  consignmentNo?: string;
  extension: string;
  usedNames: Set<string>;
}) {
  const cn = safeFilePart(input.consignmentNo || "");
  const orderId = safeFilePart(input.orderId) || "order";
  const base = cn
    ? `courier-invoice-${cn}-${orderId}`
    : `courier-invoice-${orderId}`;
  const ext = input.extension.startsWith(".")
    ? input.extension
    : `.${input.extension}`;

  let name = `${base}${ext}`;
  let i = 2;
  while (input.usedNames.has(name.toLowerCase())) {
    name = `${base}-${i}${ext}`;
    i += 1;
  }
  input.usedNames.add(name.toLowerCase());
  return name;
}

export async function fetchCourierInvoiceFile(url: string) {
  const res = await fetch(url, {
    method: "GET",
    redirect: "follow",
    headers: {
      Accept: "application/pdf,text/html,application/octet-stream,*/*",
      "User-Agent": "HilyahAdmin/1.0",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Invoice fetch failed (${res.status})`);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) {
    throw new Error("Empty invoice response");
  }

  if (
    contentType.includes("application/pdf") ||
    bytes.subarray(0, 4).toString("utf8") === "%PDF"
  ) {
    return { bytes, extension: "pdf" as const };
  }

  // Run Courier serves printable HTML invoices from invoicehtml.php.
  return { bytes, extension: "html" as const };
}

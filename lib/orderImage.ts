const STORE_ORIGIN = "https://www.hilyah.online";

/** Product photo URL saved on an order item. Relative shop paths point at the live store. */
export function orderItemImageSrc(image?: string) {
  const raw = (image || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${STORE_ORIGIN}${raw}`;
  return "";
}

export type OrderImageEntry = {
  src: string;
  title: string;
};

function safeFileStem(value: string) {
  const cleaned = value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned.slice(0, 80) || "product";
}

function imageExtension(src: string) {
  try {
    const pathname = new URL(src).pathname;
    const match = pathname.match(/\.(jpe?g|png|webp|gif|avif)$/i);
    if (match) return match[0].toLowerCase().replace(".jpeg", ".jpg");
  } catch {
    // ignore invalid urls
  }
  return ".jpg";
}

/** Unique product photos from order items, one entry per image URL. */
export function uniqueOrderImages(
  items: Array<{ image?: string; title?: string }> | undefined,
) {
  const seen = new Set<string>();
  const images: OrderImageEntry[] = [];

  for (const item of items || []) {
    const src = orderItemImageSrc(item.image);
    if (!src || seen.has(src)) continue;
    seen.add(src);
    images.push({
      src,
      title: (item.title || "").trim() || "product",
    });
  }

  return images;
}

export function orderImageFileName(entry: OrderImageEntry, used: Set<string>) {
  const stem = safeFileStem(entry.title);
  const ext = imageExtension(entry.src);
  let name = `${stem}${ext}`;
  let index = 2;
  while (used.has(name.toLowerCase())) {
    name = `${stem}-${index}${ext}`;
    index += 1;
  }
  used.add(name.toLowerCase());
  return name;
}

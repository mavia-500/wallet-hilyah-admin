/** Live storefront catalog (not Mongo products). */
export const STOREFRONT_ORIGIN = "https://www.hilyah.online";

const ALLOWED_HOSTS = new Set(["www.hilyah.online", "hilyah.online"]);

export type StorefrontProduct = {
  id: number;
  title: string;
  color: string;
  category: string;
  image: string;
  price: number;
  discountedPrice: number;
  unitPrice: number;
  href: string;
};

function productSlug(title: string) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function absoluteImage(image?: string) {
  const raw = String(image || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/")) return `${STOREFRONT_ORIGIN}${raw}`;
  return "";
}

function unitPrice(price: number, discountedPrice: number) {
  const list = Number(price) || 0;
  const discount = Number(discountedPrice) || 0;
  return Math.max(0, Math.round((list - discount) * 100) / 100);
}

export function parseStorefrontProductUrl(rawUrl: string) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { error: "Paste a product link from the storefront." };
  }

  let url: URL;
  try {
    url = new URL(
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed.replace(/^\/+/, "")}`,
    );
  } catch {
    return { error: "That does not look like a valid product link." };
  }

  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) {
    return {
      error: `Use a ${STOREFRONT_ORIGIN.replace("https://", "")} product link.`,
    };
  }

  const parts = url.pathname
    .split("/")
    .map((part) => decodeURIComponent(part).trim())
    .filter(Boolean);

  if (parts.length < 2) {
    return {
      error:
        "Link must be a product page like /bifoldwallet/product-name.",
    };
  }

  const category = parts[0].toLowerCase();
  const slug = parts[1].toLowerCase();
  if (!category || !slug) {
    return { error: "Could not read the product path from that link." };
  }

  return { category, slug, href: url.toString() };
}

async function fetchSearchIndex(): Promise<
  Array<{
    id: number;
    title: string;
    color: string;
    category: string;
    image: string;
    price: number;
    discountedPrice: number;
  }>
> {
  const res = await fetch(`${STOREFRONT_ORIGIN}/api/search-index`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Storefront catalog returned ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) {
    throw new Error("Storefront catalog response was invalid");
  }
  return data as Array<{
    id: number;
    title: string;
    color: string;
    category: string;
    image: string;
    price: number;
    discountedPrice: number;
  }>;
}

export async function resolveStorefrontProduct(rawUrl: string) {
  const parsed = parseStorefrontProductUrl(rawUrl);
  if ("error" in parsed && parsed.error) {
    return { ok: false as const, message: parsed.error };
  }

  const { category, slug } = parsed as {
    category: string;
    slug: string;
    href: string;
  };

  try {
    const catalog = await fetchSearchIndex();
    const inCategory = catalog.filter(
      (item) => String(item.category || "").toLowerCase() === category,
    );

    const bySlug = inCategory.find(
      (item) => productSlug(String(item.title || "")) === slug,
    );
    const byId =
      bySlug ||
      inCategory.find((item) => String(item.id) === slug) ||
      catalog.find((item) => productSlug(String(item.title || "")) === slug);

    if (!byId) {
      return {
        ok: false as const,
        message:
          "No matching product found on the storefront for that link.",
      };
    }

    const image = absoluteImage(byId.image);
    const product: StorefrontProduct = {
      id: Number(byId.id) || 0,
      title: String(byId.title || "").trim(),
      color: String(byId.color || "").trim(),
      category: String(byId.category || category).trim(),
      image,
      price: Number(byId.price) || 0,
      discountedPrice: Number(byId.discountedPrice) || 0,
      unitPrice: unitPrice(Number(byId.price), Number(byId.discountedPrice)),
      href: `${STOREFRONT_ORIGIN}/${String(byId.category || category)}/${productSlug(String(byId.title || ""))}`,
    };

    if (!product.title) {
      return {
        ok: false as const,
        message: "Storefront product is missing a title.",
      };
    }

    return { ok: true as const, product };
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error
          ? error.message
          : "Could not reach the storefront catalog.",
    };
  }
}

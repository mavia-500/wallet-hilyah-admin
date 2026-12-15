export type AddressCheckLevel = "ok" | "warning" | "bad" | "skipped";

export type AddressCheckInput = {
  fullName?: string;
  phone?: string;
  address?: string;
  city?: string;
  province?: string;
};

export type AddressCheckResult = {
  status: AddressCheckLevel;
  message: string;
  reasons: string[];
  suggestion: string;
  citySpellingIncorrect: boolean;
  correctedCity: string;
  checkedAt: Date;
};

function env(name: string) {
  return process.env[name]?.trim() || "";
}

export function geminiAddressSetupError() {
  if (!env("GEMINI_API_KEY")) {
    return "Gemini is not configured. Add GEMINI_API_KEY in .env.local.";
  }
  return "";
}

/** Keep skipped/error messages short for order list UI. */
function compactSkippedMessage(raw: string) {
  const message = String(raw || "").trim();
  if (!message) return "Address check skipped.";
  const lower = message.toLowerCase();
  if (
    lower.includes("quota") ||
    lower.includes("rate-limit") ||
    lower.includes("rate limit") ||
    lower.includes("exceeded your current")
  ) {
    return "Gemini quota exceeded — retry later.";
  }
  if (message.length <= 120) return message;
  return `${message.slice(0, 117).trimEnd()}…`;
}

export function addressCheckFingerprint(input: AddressCheckInput) {
  return [
    input.fullName || "",
    input.phone || "",
    input.address || "",
    input.city || "",
    input.province || "",
  ]
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, " "))
    .join("|");
}

function extractJson(text: string) {
  const raw = text.trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeStatus(value: unknown): AddressCheckLevel {
  const status = String(value || "")
    .trim()
    .toLowerCase();
  if (status === "ok" || status === "good" || status === "pass") return "ok";
  if (status === "bad" || status === "fail" || status === "invalid") return "bad";
  if (status === "warning" || status === "warn" || status === "review") {
    return "warning";
  }
  return "warning";
}

function emptyResult(
  partial: Omit<AddressCheckResult, "checkedAt" | "citySpellingIncorrect" | "correctedCity"> &
    Partial<Pick<AddressCheckResult, "citySpellingIncorrect" | "correctedCity">>,
  checkedAt: Date,
): AddressCheckResult {
  return {
    status: partial.status,
    message: partial.message,
    reasons: partial.reasons,
    suggestion: partial.suggestion,
    citySpellingIncorrect: Boolean(partial.citySpellingIncorrect),
    correctedCity: String(partial.correctedCity || "").trim(),
    checkedAt,
  };
}

export async function checkPakistanDeliveryAddress(
  input: AddressCheckInput,
): Promise<AddressCheckResult> {
  const checkedAt = new Date();
  const setup = geminiAddressSetupError();
  if (setup) {
    return emptyResult(
      {
        status: "skipped",
        message: setup,
        reasons: [],
        suggestion: "",
      },
      checkedAt,
    );
  }

  const address = String(input.address || "").trim();
  const city = String(input.city || "").trim();
  if (address.length < 5) {
    return emptyResult(
      {
        status: "bad",
        message: "Address is too short for courier delivery.",
        reasons: ["Address text is missing or too short"],
        suggestion: "",
      },
      checkedAt,
    );
  }

  const model = env("GEMINI_MODEL") || "gemini-2.0-flash";
  const apiKey = env("GEMINI_API_KEY");
  const prompt = `You review Pakistan COD courier delivery addresses for an online store (Hilyah).
This is ONLY a warning helper. Be practical, not overly strict.

Customer:
- Name: ${String(input.fullName || "").trim() || "-"}
- Address: ${address}
- City: ${city || "-"}
- Province: ${String(input.province || "").trim() || "-"}

City spelling check (required):
- Compare the City field to common Pakistan city spellings (Islamabad, Rawalpindi, Lahore, Karachi, Faisalabad, Multan, Peshawar, Quetta, Sialkot, Gujranwala, Hyderabad, Abbottabad, etc.).
- Phonetic / typing mistakes count as incorrect (example: "rawapaandee" -> "Rawalpindi", "islambad" -> "Islamabad").
- If City spelling is wrong OR clearly mistyped, set citySpellingIncorrect=true and put the proper title-case city in correctedCity.
- If City spelling looks correct, set citySpellingIncorrect=false and correctedCity to the same normalized city (or empty if city missing).
- If city spelling is incorrect, status must be at least "warning", message must mention that city spelling is incorrect, and reasons must include something like "City spelling is incorrect".

Also decide overall:
- "ok": usable for courier (enough location detail AND city spelling looks correct)
- "warning": incomplete/ambiguous OR city spelling incorrect OR city mismatch with address
- "bad": clearly not usable (nonsense, empty landmarks only, wrong country, no city context)

Return ONLY JSON:
{
  "status": "ok" | "warning" | "bad",
  "message": "one short sentence for admin",
  "reasons": ["short reason", "..."],
  "suggestion": "optional cleaned full address suggestion, or empty string",
  "citySpellingIncorrect": true | false,
  "correctedCity": "proper city spelling or empty string"
}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(25000),
      },
    );

    const data = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    if (!res.ok) {
      const err =
        data && typeof data === "object" && data.error
          ? String(
              (data.error as { message?: string }).message ||
                "Gemini request failed",
            )
          : `Gemini request failed (${res.status})`;
      return emptyResult(
        {
          status: "skipped",
          message: compactSkippedMessage(err),
          reasons: [],
          suggestion: "",
        },
        checkedAt,
      );
    }

    const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
    const first = candidates[0] as
      | { content?: { parts?: Array<{ text?: string }> } }
      | undefined;
    const text = (first?.content?.parts || [])
      .map((part) => String(part.text || ""))
      .join("\n")
      .trim();
    const parsed = extractJson(text);
    if (!parsed) {
      return emptyResult(
        {
          status: "skipped",
          message: "Gemini returned an unreadable address check result.",
          reasons: [],
          suggestion: "",
        },
        checkedAt,
      );
    }

    let reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons
          .map((reason) => String(reason || "").trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];

    const citySpellingIncorrect = Boolean(parsed.citySpellingIncorrect);
    const correctedCity = String(parsed.correctedCity || "").trim();
    let status = normalizeStatus(parsed.status);
    let message =
      String(parsed.message || "").trim() || "Address review completed.";

    if (citySpellingIncorrect) {
      if (status === "ok") status = "warning";
      if (!/city spelling/i.test(message)) {
        message = correctedCity
          ? `City spelling is incorrect. Did you mean "${correctedCity}"?`
          : "City spelling is incorrect.";
      }
      if (!reasons.some((reason) => /city spelling/i.test(reason))) {
        reasons = [
          correctedCity
            ? `City spelling is incorrect. Correct spelling: ${correctedCity}`
            : "City spelling is incorrect",
          ...reasons,
        ].slice(0, 6);
      }
    }

    return emptyResult(
      {
        status,
        message,
        reasons,
        suggestion: String(parsed.suggestion || "").trim(),
        citySpellingIncorrect,
        correctedCity,
      },
      checkedAt,
    );
  } catch (error) {
    return emptyResult(
      {
        status: "skipped",
        message: compactSkippedMessage(
          error instanceof Error
            ? error.message
            : "Could not reach Gemini for address check.",
        ),
        reasons: [],
        suggestion: "",
      },
      checkedAt,
    );
  }
}

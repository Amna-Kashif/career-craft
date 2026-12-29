import "server-only";

function str(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}
function num(name: string, fallback: number): number {
  const v = Number(str(name));
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export type AiProviderName = "anthropic" | "openai" | "mock";

const isProd = process.env.NODE_ENV === "production";

function resolveProvider(): AiProviderName | null {
  const explicit = str("AI_PROVIDER")?.toLowerCase();
  if (explicit === "mock") {
    // The mock provider exists only for automated tests and is refused in production builds.
    return isProd ? null : "mock";
  }
  if (explicit === "anthropic") return str("ANTHROPIC_API_KEY") ? "anthropic" : null;
  if (explicit === "openai") return str("OPENAI_API_KEY") ? "openai" : null;
  if (str("ANTHROPIC_API_KEY")) return "anthropic";
  if (str("OPENAI_API_KEY")) return "openai";
  return null;
}

export const env = {
  isProd,
  appUrl: str("NEXT_PUBLIC_APP_URL") ?? str("BETTER_AUTH_URL") ?? "http://localhost:3000",
  appUrlExplicit: Boolean(str("NEXT_PUBLIC_APP_URL") ?? str("BETTER_AUTH_URL")),
  databaseUrl: str("DATABASE_URL"),
  pgliteDir: str("PGLITE_DATA_DIR") ?? "./.data/pglite",
  authSecret: str("BETTER_AUTH_SECRET"),
  adminEmails: (str("ADMIN_EMAILS") ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  ai: {
    provider: resolveProvider(),
    model: str("AI_MODEL"),
    fallbackProvider: str("AI_FALLBACK_PROVIDER")?.toLowerCase() as AiProviderName | undefined,
    fallbackModel: str("AI_FALLBACK_MODEL"),
    anthropicKey: str("ANTHROPIC_API_KEY"),
    openaiKey: str("OPENAI_API_KEY"),
    timeoutMs: num("AI_TIMEOUT_MS", 90_000),
    inputCostPerMTok: num("AI_INPUT_COST_PER_MTOK", 3),
    outputCostPerMTok: num("AI_OUTPUT_COST_PER_MTOK", 15),
    embeddingModel: str("OPENAI_EMBEDDING_MODEL"),
    ocr: str("OCR_PROVIDER")?.toLowerCase() === "ai",
  },
  storage: {
    cloudName: str("CLOUDINARY_CLOUD_NAME"),
    apiKey: str("CLOUDINARY_API_KEY"),
    apiSecret: str("CLOUDINARY_API_SECRET"),
    localDir: str("LOCAL_STORAGE_DIR") ?? "./.data/uploads",
  },
  email: {
    resendKey: str("RESEND_API_KEY"),
    from: str("EMAIL_FROM") ?? "CareerCraft AI <onboarding@resend.dev>",
    requireVerification: (str("REQUIRE_EMAIL_VERIFICATION") ?? (str("RESEND_API_KEY") ? "true" : "false")) === "true",
  },
  cronSecret: str("CRON_SECRET"),
  maxUploadMb: num("MAX_UPLOAD_MB", 5),
};

export function cloudinaryConfigured() {
  return Boolean(env.storage.cloudName && env.storage.apiKey && env.storage.apiSecret);
}

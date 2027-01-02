// OpenRouter (LLM layer) configuration. Key lives in .env.local (never committed).
// Pattern mirrors lib/live/config.ts — plain env reads, boolean gate.
export interface LlmConfig {
  apiKey: string;
  model: string;
}

const DEFAULT_MODEL = "z-ai/glm-5.3-flash";

export function hasLLM(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

export function llmConfig(): LlmConfig {
  return {
    apiKey: process.env.OPENROUTER_API_KEY ?? "",
    model: process.env.OPENROUTER_MODEL?.trim() || DEFAULT_MODEL,
  };
}

/**
 * Text generation on open models.
 *
 * Default: Cloudflare Workers AI, through the Worker's AI binding, so there is no key.
 * Alternative: any OpenAI-compatible endpoint (Ollama, Groq, Gemini, OpenRouter...) by
 * setting AI_BASE_URL, AI_API_KEY and, if needed, AI_MODEL / AI_MODEL_QUICK.
 */

/** "write" is for long lesson text, "quick" for short answers where latency matters. */
export type Tier = "write" | "quick";

const WORKERS_AI_MODELS: Record<Tier, string> = {
  write: "@cf/google/gemma-4-26b-a4b-it",
  quick: "@cf/openai/gpt-oss-20b",
};

const TIMEOUT_MS = 180_000;

let workersAI: Ai | undefined;

export function useWorkersAI(binding: Ai) {
  workersAI = binding;
}

export function aiConfigured(): boolean {
  return Boolean(process.env.AI_BASE_URL || workersAI);
}

interface GenerateOptions {
  system: string;
  prompt: string;
  tier?: Tier;
  maxTokens?: number;
  /** Called with everything written so far, as it streams in. */
  onText?: (snapshot: string) => void;
}

async function openStream({ system, prompt, tier = "quick", maxTokens = 12_000 }: GenerateOptions) {
  const request = {
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
    max_tokens: maxTokens,
    temperature: 0.5,
    stream: true,
  };

  const baseUrl = process.env.AI_BASE_URL;
  if (baseUrl) {
    const model = (tier === "quick" && process.env.AI_MODEL_QUICK) || process.env.AI_MODEL;
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.AI_API_KEY ? { Authorization: `Bearer ${process.env.AI_API_KEY}` } : {}),
      },
      body: JSON.stringify({ ...request, model }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`AI provider answered ${response.status}`);
    }
    return response.body;
  }

  if (!workersAI) throw new Error("AI service not configured");
  const model = WORKERS_AI_MODELS[tier];
  // These are single-shot writing tasks, so the models' thinking step is kept off or low.
  const speed = model.includes("gpt-oss")
    ? { reasoning_effort: "low" }
    : { chat_template_kwargs: { enable_thinking: false } };
  return (await workersAI.run(model as any, { ...request, ...speed } as any)) as unknown as ReadableStream<Uint8Array>;
}

export async function generateText(options: GenerateOptions): Promise<string> {
  const stream = await openStream(options);
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  const timer = setTimeout(() => reader.cancel(new Error("timeout")).catch(() => {}), TIMEOUT_MS);

  let buffer = "";
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        const event = JSON.parse(data);
        const delta = event.choices?.[0]?.delta?.content ?? event.response;
        if (typeof delta === "string" && delta) {
          text += delta;
          options.onText?.(text);
        }
      }
    }
  } finally {
    clearTimeout(timer);
  }

  if (!text.trim()) throw new Error("The AI returned an empty response");
  return text;
}

/** Parses JSON out of a model reply, tolerating code fences or stray prose around it. */
export function parseJsonReply<T = any>(text: string): T {
  const cleaned = text.replace(/```(?:json)?\s*/gi, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.search(/[{[]/);
    const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (start === -1 || end <= start) throw new Error("AI response was not valid JSON");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

/** Generates JSON, asking a second time if the first reply doesn't parse. */
export async function generateJson<T = any>(options: GenerateOptions): Promise<T> {
  try {
    return parseJsonReply<T>(await generateText(options));
  } catch (error) {
    if (!(error instanceof SyntaxError) && !/valid JSON/.test((error as Error).message)) throw error;
    return parseJsonReply<T>(await generateText(options));
  }
}

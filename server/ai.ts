import Anthropic from "@anthropic-ai/sdk";

/** Text generation on Claude. The key is the AI_API_KEY secret. */

const MODEL = "claude-sonnet-5-5";

/** "write" is for long lesson text, "quick" for short answers where latency matters. */
export type Tier = "write" | "quick";

const EFFORT = { write: "medium", quick: "low" } as const;

const TIMEOUT_MS = 180_000;

let client: Anthropic | undefined;

export function aiConfigured(): boolean {
  return Boolean(process.env.AI_API_KEY);
}

interface GenerateOptions {
  system: string;
  prompt: string;
  tier?: Tier;
  maxTokens?: number;
  /** Called with everything written so far, as it streams in. */
  onText?: (snapshot: string) => void;
}

export async function generateText({
  system,
  prompt,
  tier = "quick",
  maxTokens = 16_000,
  onText,
}: GenerateOptions): Promise<string> {
  if (!aiConfigured()) throw new Error("AI service not configured");
  client ??= new Anthropic({ apiKey: process.env.AI_API_KEY });

  const stream = client.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: maxTokens,
      // These are single-shot writing tasks, so thinking is off for speed.
      thinking: { type: "between_tools" },
      output_config: { effort: EFFORT[tier] },
      // On a safety decline, the API re-runs the request on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: prompt }],
    },
    { signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (onText) stream.on("text", (_delta, snapshot) => onText(snapshot));

  let message;
  try {
    message = await stream.finalMessage();
  } catch (error) {
    // The provider's own message can mention billing or keys, so it goes to the log only.
    console.error("Claude request failed:", error);
    if (error instanceof Anthropic.RateLimitError) throw new Error("The AI is busy. Try again in a minute.");
    if (error instanceof Anthropic.APIError) throw new Error("The AI is unavailable right now. Try again later.");
    throw error;
  }
  console.log(`claude ${tier} in=${message.usage.input_tokens} out=${message.usage.output_tokens}`);

  if (message.stop_reason === "refusal") throw new Error("The AI declined to write this");
  const text = message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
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

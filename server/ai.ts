import Anthropic from "@anthropic-ai/sdk";

/**
 * Text generation on Claude. The key is the AI_API_KEY secret.
 * Haiku writes everything; Sonnet checks each lesson's facts before it is saved.
 */

/** "write" is for long lesson text, "quick" for short answers, "check" for fact-checking. */
export type Tier = "write" | "quick" | "check";

const MODEL = { write: "claude-haiku-5-5", quick: "claude-haiku-5-5", check: "claude-sonnet-5-5" } as const;
const EFFORT = { write: "medium", quick: "low", check: "medium" } as const;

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
  /** Stops the request early, e.g. when the person presses Stop. */
  signal?: AbortSignal;
}

export async function generateText({
  system,
  prompt,
  tier = "quick",
  maxTokens = 16_000,
  onText,
  signal,
}: GenerateOptions): Promise<string> {
  if (!aiConfigured()) throw new Error("AI service not configured");
  client ??= new Anthropic({ apiKey: process.env.AI_API_KEY });

  const request = {
    max_tokens: maxTokens,
    output_config: { effort: EFFORT[tier] },
    system,
    messages: [{ role: "user" as const, content: prompt }],
  };
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const options = { signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
  // These are single-shot tasks, so thinking is off for speed. Haiku has no server-side
  // fallback; on Sonnet a safety decline is re-run on a fallback model.
  const stream =
    tier === "check"
      ? client.beta.messages.stream(
          {
            ...request,
            model: MODEL.check,
            thinking: { type: "between_tools" },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
          },
          options,
        )
      : client.beta.messages.stream({ ...request, model: MODEL[tier], thinking: { type: "disabled" } }, options);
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
  // Strip only a fence that wraps the whole reply: lessons may hold code blocks of their own.
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const cleaned = fenced ? fenced[1] : trimmed;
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

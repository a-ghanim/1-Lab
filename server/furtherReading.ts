import { generateJson } from "./ai";

export interface FurtherReading {
  type: string;
  title: string;
  author?: string;
  url: string;
  summary?: string;
}

const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; 1Lab/1.0; link check)" };

const words = (text: string) =>
  new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** A link counts only if the page opens and its own title matches what the model claimed. */
async function opens(resource: FurtherReading): Promise<boolean> {
  try {
    const url = new URL(resource.url);
    if (url.protocol !== "https:") return false;
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
    if (!response.ok) return false;
    const html = (await response.text()).slice(0, 200_000);
    const pageTitle = words(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "");
    const claimed = words(resource.title);
    return Array.from(claimed).some((word) => pageTitle.has(word));
  } catch {
    return false;
  }
}

/** Looks an article up by title. Returns nothing for missing and disambiguation pages. */
async function wikipediaArticle(title: string): Promise<FurtherReading | undefined> {
  try {
    const path = encodeURIComponent(title.trim().replace(/ /g, "_"));
    const response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${path}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return undefined;
    const page = (await response.json()) as any;
    if (page.type !== "standard") return undefined;
    return {
      type: "article",
      title: page.title,
      author: "Wikipedia",
      url: page.content_urls.desktop.page,
      summary: page.description,
    };
  } catch {
    return undefined;
  }
}

/**
 * Models invent links, but they know Wikipedia's article titles well. So a suggested link is
 * kept only if it really opens, and the list is filled up to three with articles that exist.
 */
export async function findResources(topic: string, moduleTitle: string): Promise<FurtherReading[]> {
  let suggested: FurtherReading[] = [];
  let articleTitles: string[] = [];
  try {
    const reply = await generateJson({
      system: "You are a research librarian. Return ONLY valid JSON, no markdown.",
      prompt: `Suggest reading for someone studying "${moduleTitle}" in a course on "${topic}".

Return ONLY this JSON:
{
  "pages": [{ "type": "course|video|article|paper", "title": "Exact title of the page", "author": "Author or publisher", "url": "https://...", "summary": "One sentence" }],
  "wikipedia": ["Exact article title"]
}

"pages": up to 3 free, well-known pages (Khan Academy, MIT OpenCourseWare, open textbooks, museums, universities). Only include one if you are sure of its URL.
"wikipedia": 4 English Wikipedia articles, most relevant to this module first.`,
      maxTokens: 1500,
    });
    suggested = Array.isArray(reply?.pages) ? reply.pages.filter((r: any) => r?.url && r?.title).slice(0, 3) : [];
    articleTitles = Array.isArray(reply?.wikipedia)
      ? reply.wikipedia.filter((t: unknown) => typeof t === "string").slice(0, 4)
      : [];
  } catch (error) {
    console.error("Resource suggestions failed:", error);
  }

  const [opened, articles] = await Promise.all([
    Promise.all(suggested.map(opens)),
    Promise.all(articleTitles.map(wikipediaArticle)),
  ]);
  const resources = suggested.filter((_, i) => opened[i]);
  for (const article of articles) {
    if (article && resources.length < 3 && !resources.some((r) => r.url === article.url)) resources.push(article);
  }
  return resources;
}

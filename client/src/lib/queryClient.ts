import { QueryClient, QueryFunction } from "@tanstack/react-query";
import type { RefusalAction } from "@shared/refusals";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
}

/** A request the server turned away: its sentence, whether it is a day's limit, and what the person can do about it. */
export class Refused extends Error {
  readonly limit: boolean;
  readonly action?: RefusalAction;

  constructor(message: string, from?: { limit?: unknown; action?: RefusalAction } | null) {
    super(message);
    this.limit = from?.limit === true;
    this.action = from?.action;
  }
}

/**
 * Why a request was turned away, in words for the person: the server's own sentence when it chose one (a day's limit,
 * a record that is gone), otherwise the fallback. A lost connection (no response) and a server fault get the fallback,
 * because what they carry was not written for people.
 */
export async function refused(res: Response | null, fallback: string): Promise<Refused> {
  if (!res || res.status >= 500) return new Refused(fallback);
  const body = await res.json().catch(() => null);
  return new Refused(body?.error || fallback, body);
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
): Promise<Response> {
  const res = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const res = await fetch(queryKey.join("/") as string, {
      credentials: "include",
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});

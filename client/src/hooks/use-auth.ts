import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { User } from "@shared/models/auth";

export interface AccountUser extends User {
  identities: { provider: string; email: string | null; createdAt: string | null }[];
}

async function fetchUser(): Promise<AccountUser | null> {
  const response = await fetch("/api/auth/user", { credentials: "include" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`${response.status}: ${response.statusText}`);
  return response.json();
}

/** Signing out is a form POST, so the server can end the session and send the browser home. */
export function signOut() {
  const form = document.createElement("form");
  form.method = "post";
  form.action = "/api/logout";
  document.body.appendChild(form);
  form.submit();
}

/** Starts Google sign-in. A guest who signs in keeps their workspace. */
export function signInWithGoogle() {
  window.location.href = "/api/auth/google";
}

export function useAuth() {
  const queryClient = useQueryClient();
  const { data: user, isLoading, error, refetch } = useQuery<AccountUser | null>({
    queryKey: ["/api/auth/user"],
    queryFn: fetchUser,
    retry: false,
    staleTime: 1000 * 60 * 5,
  });

  const logoutMutation = useMutation({
    mutationFn: async () => signOut(),
    onSuccess: () => queryClient.setQueryData(["/api/auth/user"], null),
  });

  return {
    user,
    isLoading,
    /** Set when the server couldn't be asked (not when the visitor is simply signed out). */
    error,
    retry: refetch,
    isAuthenticated: !!user,
    isGuest: !!user?.isGuest,
    logout: logoutMutation.mutate,
    isLoggingOut: logoutMutation.isPending,
  };
}

/** Which ways in the server offers; Google appears only once its keys are set. */
export function useProviders() {
  return useQuery<{ guest: boolean; google: boolean }>({
    queryKey: ["/api/auth/providers"],
    queryFn: async () => {
      const res = await fetch("/api/auth/providers");
      if (!res.ok) return { guest: true, google: false };
      return res.json();
    },
    staleTime: Infinity,
  });
}

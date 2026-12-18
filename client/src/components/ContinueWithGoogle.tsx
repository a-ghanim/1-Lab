import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signInWithGoogle } from "@/hooks/use-auth";

/** Google's own "G" mark, in its colours, as Google's sign-in branding asks. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" className="h-4 w-4" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

/** `primary` fills the button: use it where signing in is the main thing to do on the screen. */
export function ContinueWithGoogle({ className = "", primary = false }: { className?: string; primary?: boolean }) {
  const [going, setGoing] = useState(false);
  // Coming back from Google with the Back button restores this page as it was: undo "Opening Google…".
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => e.persisted && setGoing(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  return (
    <Button
      variant={primary ? "default" : "outline"}
      className={`gap-2 rounded-none ${className}`}
      disabled={going}
      onClick={() => {
        setGoing(true);
        signInWithGoogle();
      }}
    >
      {going ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : primary ? (
        <span className="-ml-1 flex h-6 w-6 items-center justify-center bg-white">
          <GoogleMark />
        </span>
      ) : (
        <GoogleMark />
      )}
      {going ? "Opening Google…" : "Continue with Google"}
    </Button>
  );
}

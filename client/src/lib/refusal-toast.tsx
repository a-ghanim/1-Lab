import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { ToastAction } from "@/components/ui/toast";
import { signInWithGoogle } from "@/hooks/use-auth";
import { toast } from "@/hooks/use-toast";
import type { RefusalAction } from "@shared/refusals";

/** The Plan part of Settings, which is brought into view when the address ends like this. */
export const PLAN_LINK = "/settings#settings-plan";

/** A chat question turned away before the server kept it: why, and what can be done about it. */
export interface TurnedAway {
  question: string;
  error: string;
  canRetry: boolean;
  action?: RefusalAction;
}

/** By course, until the question is sent or cleared. For this visit only: after a reload the reason may not be true. */
export const chatRefusals = new Map<string, TurnedAway>();

let closeWaiting: (() => void) | undefined;

/** Closes the limit refusal that is waiting, if there is one: for when it has stopped being true. */
export function dismissRefusal() {
  closeWaiting?.();
  closeWaiting = undefined;
}

/** A refusal sends people to Plan, so arriving in Settings by any way closes it. */
export function RefusalWatch() {
  const [location] = useLocation();
  useEffect(() => {
    if (location === "/settings") dismissRefusal();
  }, [location]);
  return null;
}

/**
 * Says why the server turned a request away. A day's limit comes with what to do next, so it stays until the person
 * closes it, with the one thing they can do about it. Any other reason is a failure and closes by itself.
 * `onLeave` runs before the button takes the person away, to keep what they typed.
 */
export function refusalToast(
  { message, limit, action }: { message: string; limit?: boolean; action?: RefusalAction },
  onLeave?: () => void,
) {
  const shown = toast({
    description: message,
    // A used-up allowance is not a failure, so it is not red.
    variant: limit ? "default" : "destructive",
    duration: limit ? Infinity : undefined,
    action:
      action === "plan" ? (
        <ToastAction altText="Open Plan in Settings" asChild>
          <Link href={PLAN_LINK} onClick={onLeave}>
            See Plan
          </Link>
        </ToastAction>
      ) : action === "signin" ? (
        <ToastAction
          altText="Sign in with Google from the header"
          onClick={() => {
            onLeave?.();
            signInWithGoogle();
          }}
        >
          Sign in
        </ToastAction>
      ) : undefined,
  });
  if (limit) closeWaiting = shown.dismiss;
}

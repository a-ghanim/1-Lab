import { Link } from "wouter";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";

/**
 * Says why the server turned a request away. A limit comes with what to do next, so it stays until the person
 * closes it, with a way to Settings when the sentence sends them there. Any other reason closes by itself.
 */
export function refusalToast(description: string, limit: boolean) {
  toast({
    description,
    variant: "destructive",
    duration: limit ? Infinity : undefined,
    action:
      limit && description.includes("Settings") ? (
        <ToastAction altText="Open Settings" asChild>
          <Link href="/settings">Settings</Link>
        </ToastAction>
      ) : undefined,
  });
}

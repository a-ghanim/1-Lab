import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Share2, Copy, Check, Loader2, Link2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { SharedCourse } from "@shared/schema";

interface ShareCourseDialogProps {
  courseId: string;
  courseTitle?: string;
}

export function ShareCourseDialog({ courseId, courseTitle }: ShareCourseDialogProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: existingShare, isLoading: checkingExisting } = useQuery<SharedCourse | null>({
    queryKey: ["/api/courses", courseId, "share"],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/share-status`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: open,
    retry: false,
  });

  const generateShareLink = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/share`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Couldn't create the link. Try again.");
      return res.json();
    },
    onSuccess: (share) => {
      queryClient.setQueryData(["/api/courses", courseId, "share"], share);
    },
    onError: (error: Error) => {
      toast({ title: error.message, variant: "destructive" });
    },
  });

  const stopSharing = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/share`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Couldn't stop sharing. Try again.");
    },
    onSuccess: () => {
      queryClient.setQueryData(["/api/courses", courseId, "share"], null);
      generateShareLink.reset();
      toast({ title: "Sharing stopped. The link no longer works." });
    },
    onError: (error: Error) => {
      toast({ title: error.message, variant: "destructive" });
    },
  });

  const shareCode = existingShare?.shareCode || generateShareLink.data?.shareCode;
  const shareUrl = shareCode ? `${window.location.origin}/shared/${shareCode}` : null;

  const copyToClipboard = async () => {
    if (!shareUrl) return;
    
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({ title: "Link copied" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Couldn't copy. Select the link and copy it yourself.", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
          data-testid="button-share-course"
        >
          <Share2 className="w-4 h-4" strokeWidth={1.5} />
          Share
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md" data-testid="dialog-share-course">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="w-5 h-5" strokeWidth={1.5} />
            Share this course
          </DialogTitle>
          <DialogDescription>
            Anyone with the link can read {courseTitle ? `“${courseTitle}”` : "this course"}. They can't change it or see your progress.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          {checkingExisting ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : shareUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={shareUrl}
                  className="font-mono text-sm"
                  aria-label="Share link"
                  onFocus={(e) => e.currentTarget.select()}
                  data-testid="input-share-url"
                />
                <Button
                  size="icon"
                  variant="outline"
                  onClick={copyToClipboard}
                  aria-label={copied ? "Link copied" : "Copy link"}
                  data-testid="button-copy-share-link"
                >
                  {copied ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="-ml-2 px-2 text-muted-foreground hover:text-foreground"
                onClick={() => stopSharing.mutate()}
                disabled={stopSharing.isPending}
              >
                {stopSharing.isPending ? "Stopping…" : "Stop sharing"}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">

              <Button
                onClick={() => generateShareLink.mutate()}
                disabled={generateShareLink.isPending}
                className="w-full gap-2"
                data-testid="button-generate-share-link"
              >
                {generateShareLink.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creating…
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    Create link
                  </>
                )}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

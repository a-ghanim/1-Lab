import { useToast } from "@/hooks/use-toast"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

export function Toaster() {
  const { toasts } = useToast()
  // A toast that waits to be closed sits near the foot of a phone, clear of what was typed and of the bar at the
  // bottom. From 768px it is below the 56px header, in the middle: clear of the header, and of the assistant's panel
  // at the side of a wide course page. It keeps that place while it fades out.
  const open = toasts.filter((t) => t.open !== false)
  const waiting = (open.length ? open : toasts).some((t) => t.duration === Infinity)

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        const waits = props.duration === Infinity
        return (
          <Toast key={id} {...props} className={waits ? "data-[state=open]:slide-in-from-bottom-full! data-[state=open]:md:slide-in-from-top-full!" : undefined}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
              {/* Under the sentence, so the sentence has the width and only Close is at the side. */}
              {action && <div className="pt-2">{action}</div>}
            </div>
            <ToastClose
              aria-label="Close"
              // A toast that waits to be closed shows how: not only on hover or focus.
              className={waits ? "opacity-100 group-[.destructive]:text-destructive-foreground" : undefined}
            />
          </Toast>
        )
      })}
      <ToastViewport className={waiting ? "top-auto bottom-20 sm:bottom-20 md:bottom-auto md:left-1/2 md:right-auto md:top-14 md:-translate-x-1/2" : undefined} />
    </ToastProvider>
  )
}

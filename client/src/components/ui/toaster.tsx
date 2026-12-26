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
  // A toast that waits to be closed sits below the 56px header, so it covers neither the header nor, at the foot of
  // the screen, the assistant's box and Send. It keeps that place while it fades out.
  const open = toasts.filter((t) => t.open !== false)
  const atTop = (open.length ? open : toasts).some((t) => t.duration === Infinity)

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        const waits = props.duration === Infinity
        return (
          <Toast key={id} {...props} className={waits ? "data-[state=open]:sm:slide-in-from-top-full!" : undefined}>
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
      <ToastViewport className={atTop ? "top-14 sm:bottom-auto sm:top-14" : undefined} />
    </ToastProvider>
  )
}

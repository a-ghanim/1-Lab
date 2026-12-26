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

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose
              aria-label="Close"
              // A toast that waits to be closed shows how: not only on hover or focus.
              className={props.duration === Infinity ? "opacity-100 group-[.destructive]:text-destructive-foreground" : undefined}
            />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}

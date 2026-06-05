"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

// ── Context ──

interface DialogContextType {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const DialogContext = React.createContext<DialogContextType | null>(null);

function useDialog(): DialogContextType {
  const context = React.useContext(DialogContext);
  if (!context) {
    throw new Error("Dialog components must be used within <Dialog>");
  }
  return context;
}

// ── Root ──

interface DialogProps {
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function Dialog({ children, open: controlledOpen, onOpenChange }: DialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = React.useCallback(
    (value: boolean) => {
      if (!isControlled) setUncontrolledOpen(value);
      onOpenChange?.(value);
    },
    [isControlled, onOpenChange],
  );

  return (
    <DialogContext.Provider value={{ open, setOpen }}>
      {children}
    </DialogContext.Provider>
  );
}

// ── Trigger ──

interface DialogTriggerProps {
  children: React.ReactElement;
  className?: string;
}

function DialogTrigger({ children, className }: DialogTriggerProps) {
  const { setOpen } = useDialog();
  const child = React.Children.only(children);

  return React.cloneElement(
    child,
    Object.assign(
      {
        className: cn(className, (child.props as { className?: string }).className),
      },
      {
        onClick: (e: React.MouseEvent) => {
          (child.props as { onClick?: (e: React.MouseEvent) => void }).onClick?.(e);
          setOpen(true);
        },
      },
    ) as React.HTMLAttributes<HTMLElement>,
  );
}

// ── Content ──

interface DialogContentProps
  extends Omit<React.HTMLAttributes<HTMLDialogElement>, "className"> {
  className?: string;
  showClose?: boolean;
}

const DialogContent = React.forwardRef<HTMLDialogElement, DialogContentProps>(
  ({ className, children, showClose = true, ...props }, forwardedRef) => {
    const { open, setOpen } = useDialog();
    const internalRef = React.useRef<HTMLDialogElement>(null);

    React.useEffect(() => {
      const el = internalRef.current;
      if (!el) return;
      if (open) {
        el.showModal();
      } else {
        el.close();
      }
    }, [open]);

    React.useEffect(() => {
      const el = internalRef.current;
      if (!el) return;
      const handleClose = () => setOpen(false);
      el.addEventListener("close", handleClose);
      return () => el.removeEventListener("close", handleClose);
    }, [setOpen]);

    return (
      <dialog
        ref={forwardedRef ?? internalRef}
        className={cn(
          "fixed left-[50%] top-[50%] z-50 min-w-[400px] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-xl border border-border bg-background p-6 shadow-lg backdrop:bg-black/80 open:flex open:flex-col",
          className,
        )}
        {...props}
      >
        {children}
        {showClose && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </button>
        )}
      </dialog>
    );
  },
);
DialogContent.displayName = "DialogContent";

// ── Header ──

function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col space-y-1.5 text-center sm:text-left",
        className,
      )}
      {...props}
    />
  );
}

// ── Title ──

function DialogTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={cn(
        "text-lg font-semibold leading-none tracking-tight",
        className,
      )}
      {...props}
    />
  );
}

// ── Description ──

function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

// ── Footer ──

function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
};

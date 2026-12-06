import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@ncku-hsulab/ui/confirm-dialog";

export type ConfirmOptions = {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
};
type Request = ConfirmOptions & { message: string };

const Context = createContext<(message: string, options?: ConfirmOptions) => Promise<boolean>>(
  async () => false,
);
/** Asks with the shared `ConfirmDialog` and resolves with the answer. */
export const useConfirm = () => useContext(Context);

/**
 * The workspace's confirmations as a promise (`await confirm(…)`), drawn by the package's one
 * `ConfirmDialog` (friction level "confirm"). Callers give a title that states the consequence,
 * one sentence of detail and a verb for the action.
 */
export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const pending = useRef<((value: boolean) => void) | null>(null);
  useEffect(
    () => () => {
      pending.current?.(false);
    },
    [],
  );
  const finish = (answer: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    setOpen(false);
    resolve?.(answer);
  };
  return (
    <Context.Provider
      value={(message, options) =>
        new Promise((resolve) => {
          pending.current?.(false);
          pending.current = resolve;
          setRequest({ message, ...options });
          setOpen(true);
        })
      }
    >
      {children}
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => !next && finish(false)}
        title={request?.title ?? "確認操作"}
        description={request?.message}
        confirmLabel={request?.confirmLabel ?? "確認"}
        cancelLabel={request?.cancelLabel ?? "取消"}
        destructive={request?.destructive}
        onConfirm={() => finish(true)}
      />
    </Context.Provider>
  );
}

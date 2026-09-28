import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";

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
export const useConfirm = () => useContext(Context);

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
      <AlertDialog open={open} onOpenChange={(next) => !next && finish(false)}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{request?.title ?? "確認操作"}</AlertDialogTitle>
            <AlertDialogDescription className="text-pretty">
              {request?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => finish(false)}>
              {request?.cancelLabel ?? "取消"}
            </AlertDialogCancel>
            <AlertDialogAction
              className={
                request?.destructive ? buttonVariants({ variant: "destructive" }) : undefined
              }
              onClick={() => finish(true)}
            >
              {request?.confirmLabel ?? "確認"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Context.Provider>
  );
}

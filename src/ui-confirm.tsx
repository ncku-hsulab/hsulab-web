import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogHeading } from "@ariakit/react";
import { motion, useReducedMotion } from "motion/react";
import styles from "./ui-confirm.module.css";

const Context = createContext<(message: string) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(Context);

export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef<((value: boolean) => void) | null>(null);
  const reduced = useReducedMotion();
  useEffect(
    () => () => {
      pending.current?.(false);
    },
    [],
  );
  const finish = (answer: boolean) => {
    const resolve = pending.current;
    pending.current = null;
    setMessage(null);
    resolve?.(answer);
  };
  return (
    <Context.Provider
      value={(text) =>
        new Promise((resolve) => {
          pending.current?.(false);
          pending.current = resolve;
          setMessage(text);
        })
      }
    >
      {children}
      <Dialog
        open={message !== null}
        onClose={() => finish(false)}
        unmountOnHide
        className={styles.dialog}
        backdrop={<div className={styles.backdrop} />}
        render={
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.18 }}
          />
        }
      >
        <DialogHeading className={styles.heading}>確認操作</DialogHeading>
        <p>{message}</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => finish(false)}>
            取消
          </button>
          <button type="button" onClick={() => finish(true)}>
            確認
          </button>
        </div>
      </Dialog>
    </Context.Provider>
  );
}

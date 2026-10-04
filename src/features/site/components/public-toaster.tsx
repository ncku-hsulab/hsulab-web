import { type CSSProperties } from "react";
import { Toaster } from "sonner";
import "@/features/site/styles/public-toaster.css";

/**
 * Short confirmations on the public site (e.g. "Copied"). The workspace toaster reads
 * workspace theme tokens, so the public pages get their own in the public palette.
 * On phones it sits above the floating article outline instead of covering it.
 */
export function PublicToaster() {
  return (
    <Toaster
      position="bottom-right"
      mobileOffset={{ bottom: "84px" }}
      duration={2200}
      visibleToasts={2}
      toastOptions={{
        classNames: {
          title: "public-toast__title",
          description: "public-toast__description",
        },
      }}
      style={
        {
          "--normal-bg": "#171915",
          "--normal-text": "#f4f5ec",
          "--normal-border": "#2a3326",
          "--border-radius": "14px",
          fontFamily: '"DM Sans", "Noto Sans TC", sans-serif',
        } as CSSProperties
      }
    />
  );
}

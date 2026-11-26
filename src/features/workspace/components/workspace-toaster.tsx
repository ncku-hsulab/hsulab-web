import { Toaster } from "@/components/ui/sonner";
import { useMediaQuery } from "@/hooks/use-media-query";

/**
 * Short confirmations. On phones they drop from the top, so they never cover the tab bar,
 * a floating button, the tour's note or the install card at the bottom.
 */
export function WorkspaceToaster() {
  const desktop = useMediaQuery("(min-width: 1024px)");
  return (
    <Toaster position={desktop ? "bottom-right" : "top-center"} richColors={false} closeButton />
  );
}

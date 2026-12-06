import { Callout, CalloutStack } from "@ncku-hsulab/ui/callout";
import { useGettingStarted } from "./getting-started-provider";

/**
 * The workspace home's one card after 稍後: 完成設定 opens 開始使用; ✕ hides the card on this
 * device for seven days (開始使用 itself does not open by itself again).
 */
export function SetupCard() {
  const value = useGettingStarted();
  if (!value?.cardVisible) return null;
  const { setup, open, hideCard } = value;
  return (
    <CalloutStack label="待完成">
      {[
        <Callout
          key="setup"
          tone="brand"
          icon={<img src="/app/icon-192.png" alt="" className="size-full rounded-[inherit]" />}
          title="完成設定"
          detail={`還有 ${setup.progress.left} 項`}
          onOpen={open}
          dismissLabel="7 天內不再顯示"
          onDismiss={() => {
            hideCard();
            // The card leaves; keyboard focus stays on the page instead of the document.
            document.getElementById("main-content")?.focus({ preventScroll: true });
          }}
        />,
      ]}
    </CalloutStack>
  );
}

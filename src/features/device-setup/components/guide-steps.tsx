import {
  Compass,
  Download,
  Ellipsis,
  EllipsisVertical,
  MonitorDown,
  Share,
  SlidersHorizontal,
  SquarePlus,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { GuideStep, GuideVisual } from "@/features/device-setup/lib/device-setup";

/**
 * Numbered steps, each with a small picture of the control to look for: the browser's bar
 * with that one button lit, or the menu row to pick. Pictures are decorative; the text says
 * everything.
 */
export function GuideSteps({ steps, className }: { steps: GuideStep[]; className?: string }) {
  return (
    <ol className={cn("grid gap-5 text-left", className)}>
      {steps.map((step, index) => (
        <li key={step.text} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5">
          <span
            aria-hidden
            className="grid size-6 place-items-center rounded-full bg-primary text-[12px] font-semibold text-primary-foreground tabular-nums"
          >
            {index + 1}
          </span>
          <span className="pt-0.5 text-[15px] leading-snug text-pretty">{step.text}</span>
          {step.visual && (
            <span className="col-start-2">
              <Visual kind={step.visual} />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

const lit =
  "grid size-8 place-items-center rounded-full bg-marker text-[#191c18] ring-4 ring-marker/35";

function Bar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-11 w-full max-w-[15.5rem] items-center gap-2 rounded-2xl bg-muted px-2.5 text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

function Url({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex h-7 min-w-0 flex-1 items-center rounded-full bg-background px-3 font-mono text-[11px] text-muted-foreground",
        className,
      )}
    >
      hsulab.net
    </span>
  );
}

function MenuRow({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span
      aria-hidden
      className="flex h-11 w-full max-w-[15.5rem] items-center justify-between gap-3 rounded-2xl bg-muted px-4 text-[14px] font-medium text-foreground"
    >
      <span className="rounded-md bg-marker/70 text-[#191c18] px-1.5 py-0.5">{label}</span>
      <Icon className="size-[18px]" />
    </span>
  );
}

function Visual({ kind }: { kind: GuideVisual }) {
  switch (kind) {
    case "ios-share":
      return (
        <Bar className="justify-around">
          <span className="text-[18px] leading-none">‹</span>
          <span className="text-[18px] leading-none opacity-50">›</span>
          <span className={lit}>
            <Share className="size-[17px]" />
          </span>
          <span className="size-4 rounded-[4px] border-2 border-current opacity-60" />
          <span className="size-4 rounded-[4px] border-2 border-current opacity-60" />
        </Bar>
      );
    case "add-home":
      return <MenuRow icon={SquarePlus} label="加入主畫面" />;
    case "android-menu":
      return (
        <Bar>
          <Url />
          <span className={lit}>
            <EllipsisVertical className="size-[18px]" />
          </span>
        </Bar>
      );
    case "android-install":
      return <MenuRow icon={Download} label="安裝應用程式" />;
    case "address-install":
      return (
        <Bar>
          <Url />
          <span className={lit}>
            <MonitorDown className="size-[16px]" />
          </span>
        </Bar>
      );
    case "mac-dock":
      return <MenuRow icon={SquarePlus} label="加入 Dock" />;
    case "site-settings":
      return (
        <Bar>
          <span className={lit}>
            <SlidersHorizontal className="size-[15px]" />
          </span>
          <Url />
        </Bar>
      );
    case "in-app-menu":
      return (
        <Bar className="justify-between">
          <span className="truncate pl-1 text-[12px]">hsulab.net</span>
          <span className={lit}>
            <Ellipsis className="size-[18px]" />
          </span>
        </Bar>
      );
    case "open-browser":
      return <MenuRow icon={Compass} label="用瀏覽器開啟" />;
  }
}

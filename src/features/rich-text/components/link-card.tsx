import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2Off,
  Mail,
  Pencil,
  Phone,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/** How a link reads at a glance: where it goes, and the address in full underneath. */
export function describeHref(href: string): { icon: LucideIcon; title: string; detail: string } {
  if (href.startsWith("mailto:")) return { icon: Mail, title: href.slice(7), detail: "Email" };
  if (href.startsWith("tel:")) return { icon: Phone, title: href.slice(4), detail: "電話" };
  if (href.startsWith("/") || href.startsWith("#"))
    return { icon: Globe, title: "站內連結", detail: href };
  try {
    const url = new URL(href);
    return {
      icon: Globe,
      title: url.hostname.replace(/^www\./, ""),
      detail: `${url.pathname === "/" ? "" : url.pathname}${url.search}${url.hash}` || href,
    };
  } catch {
    return { icon: Globe, title: href, detail: "" };
  }
}

function Action({
  label,
  icon: Icon,
  onClick,
  href,
  destructive,
}: {
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  href?: string;
  destructive?: boolean;
}) {
  const className = cn(
    "grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-10",
    destructive && "hover:bg-destructive/10 hover:text-destructive",
  );
  if (href)
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        title={label}
        className={className}
      >
        <Icon className="size-4" aria-hidden />
      </a>
    );
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // Keep the caret in the link so the card stays put.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={className}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/** Shown while the caret is in a link (tap a link on phones): open, copy, edit, remove. */
export function LinkCard({
  href,
  onEdit,
  onRemove,
}: {
  href: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { icon: Icon, title, detail } = describeHref(href);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      /* Clipboard unavailable (plain HTTP); the address stays visible to copy by hand. */
    }
  };
  return (
    <div className="flex w-[min(22rem,calc(100vw-1.5rem))] items-center gap-2 rounded-2xl bg-popover p-1.5 pl-2.5 shadow-float">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[13px] font-medium">{title}</span>
        {detail && (
          <span className="block truncate font-mono text-[11px] text-muted-foreground">
            {detail}
          </span>
        )}
      </span>
      <Action label="開啟連結" icon={ExternalLink} href={href} />
      <Action
        label={copied ? "已複製" : "複製網址"}
        icon={copied ? Check : Copy}
        onClick={() => void copy()}
      />
      <Action label="編輯連結" icon={Pencil} onClick={onEdit} />
      <Action label="移除連結" icon={Link2Off} onClick={onRemove} destructive />
    </div>
  );
}

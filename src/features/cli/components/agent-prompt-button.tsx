import { Bot } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { cn } from "@/lib/utils";
import { agentPrompt, agentPromptLabel } from "@/features/cli/lib/agent-prompt";

/** Copies the agent prompt; the member pastes it and writes the task after 「My task:」. */
export function AgentPromptButton({
  tone = "primary",
  className,
}: {
  tone?: "primary" | "quiet";
  className?: string;
}) {
  return (
    <CopyButton
      text={() => agentPrompt}
      label={agentPromptLabel}
      preview="貼到 agent 後，在 My task: 後面寫下你的任務。"
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-[13.5px] font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none pointer-coarse:h-11",
        tone === "primary"
          ? "bg-primary text-primary-foreground hover:bg-primary/90"
          : "bg-card text-foreground shadow-soft hover:bg-accent",
        className,
      )}
    >
      <Bot className="size-4" aria-hidden />
      {agentPromptLabel}
    </CopyButton>
  );
}

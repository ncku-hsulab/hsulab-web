import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { agentPrompt } from "@/features/cli/lib/agent-prompt";

/**
 * The agent prompt as a readable document, with a placeholder after 「My task:」 that shows
 * where the member writes; only the prompt itself is copied.
 */
export function AgentPromptBlock() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2400);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="grid gap-4">
      <pre className="m-0 rounded-2xl bg-muted/50 px-4 py-4 font-mono text-[12.5px] leading-[1.75] whitespace-pre-wrap text-foreground [overflow-wrap:anywhere] max-sm:-mx-4 max-sm:rounded-none sm:px-6 sm:py-5 sm:text-[13px]">
        {agentPrompt.trimEnd()}{" "}
        <span className="rounded bg-marker/60 px-1 font-sans text-foreground select-none">
          （在這裡寫下你的任務）
        </span>
      </pre>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <CopyButton
          text={() => agentPrompt}
          label="複製提示詞"
          preview="貼到 agent 後，在 My task: 後面寫下你的任務。"
          onCopied={() => setCopied(true)}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          <span aria-live="polite">{copied ? "已複製" : "複製提示詞"}</span>
        </CopyButton>
      </div>
    </div>
  );
}

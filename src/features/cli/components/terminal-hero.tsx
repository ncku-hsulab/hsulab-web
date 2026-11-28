import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/features/brand/components/logo";
import { cn } from "@/lib/utils";
import "@/features/cli/styles/cli.css";

type Line =
  | { kind: "command"; text: string }
  | { kind: "output"; text: string; tone: "ok" | "muted" };

export function terminalScript(name: string): Line[] {
  return [
    {
      kind: "command",
      text: "curl -fsSL https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.sh | sh",
    },
    { kind: "output", tone: "ok", text: "已核對校驗碼與簽章，安裝 hsulab v0.1.1" },
    { kind: "command", text: "hsulab auth login" },
    { kind: "output", tone: "muted", text: "在瀏覽器核准 HsuLab CLI…" },
    { kind: "output", tone: "ok", text: `已登入 ${name}` },
    { kind: "command", text: "hsulab site content create --file gpu-cluster.md" },
    { kind: "output", tone: "ok", text: "已建立草稿「升級 GPU 叢集」" },
  ];
}

/** How far the session has played: whole lines shown, and characters of the one typing. */
type Progress = { lines: number; chars: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function LineView({ line, chars }: { line: Line; chars?: number }) {
  const text = chars === undefined ? line.text : line.text.slice(0, chars);
  if (line.kind === "command")
    return (
      <div className="[overflow-wrap:anywhere]">
        <span className="text-muted-foreground select-none">$ </span>
        {text}
      </div>
    );
  return (
    <div
      className={cn(
        "pl-[2ch] [overflow-wrap:anywhere]",
        line.tone === "muted" ? "text-muted-foreground" : "text-foreground",
      )}
    >
      <span className={line.tone === "ok" ? "text-marker" : undefined}>
        {line.tone === "ok" ? "✓" : "→"}
      </span>{" "}
      {text}
    </div>
  );
}

/**
 * The page's centrepiece: a terminal that plays a short session once it scrolls into view.
 * Decoration only (the real commands are in the steps below); reduced motion shows the end.
 */
export function TerminalHero({ name }: { name: string }) {
  const script = terminalScript(name);
  const reduced = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const [progress, setProgress] = useState<Progress>({ lines: 0, chars: 0 });
  const [state, setState] = useState<"idle" | "playing" | "done">("idle");
  const done = reduced || state === "done";

  // Start when at least part of the window is on screen; once per mount (or 重播).
  useEffect(() => {
    if (reduced || state !== "idle") return;
    const element = frame.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setState("playing");
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [reduced, state]);

  useEffect(() => {
    if (reduced || state !== "playing") return;
    let cancelled = false;
    const play = async () => {
      await wait(400);
      for (let index = 0; index < script.length; index++) {
        const line = script[index]!;
        if (line.kind === "command") {
          for (let chars = 1; chars <= line.text.length; chars++) {
            if (cancelled) return;
            setProgress({ lines: index, chars });
            // Long URLs type faster so the first line does not drag.
            const base = line.text.length > 60 ? 14 : 30;
            await wait(base + Math.random() * 10 - 5);
          }
          await wait(380);
        } else {
          await wait(index > 0 && script[index - 1]!.kind === "command" ? 0 : 260);
        }
        if (cancelled) return;
        setProgress({ lines: index + 1, chars: 0 });
      }
      if (!cancelled) setState("done");
    };
    void play();
    return () => {
      cancelled = true;
    };
    // `run` restarts it; the script only changes with the name, which is fixed per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, state, run]);

  const replay = () => {
    setProgress({ lines: 0, chars: 0 });
    setRun((value) => value + 1);
    setState("playing");
  };

  const shown = done ? script.length : progress.lines;
  const typing = !done && state === "playing" ? script[progress.lines] : undefined;

  return (
    <figure className="m-0 max-sm:-mx-4">
      <figcaption className="sr-only">
        終端機示範：用一行指令安裝 hsulab，登入後以 Markdown 檔建立網站草稿。實際指令見下方步驟。
      </figcaption>
      <div
        ref={frame}
        aria-hidden
        className="surface-inverse overflow-hidden rounded-[20px] shadow-[0_24px_60px_-30px_rgb(25_28_24/0.55)] max-sm:rounded-none"
      >
        <div className="flex h-11 items-center gap-2 border-b border-border px-4">
          <Logo tone="dark" size={16} />
          <span className="font-mono text-[12.5px] text-muted-foreground">hsulab</span>
          {done && !reduced && (
            <button
              type="button"
              tabIndex={-1}
              onClick={replay}
              className="ml-auto rounded px-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
            >
              重播
            </button>
          )}
        </div>
        {/* The finished session sits invisibly underneath to fix the height: nothing jumps. */}
        <div className="grid px-4 py-4 font-mono text-[13px] leading-6 sm:px-6 sm:py-5 sm:text-[13.5px]">
          <div className="invisible col-start-1 row-start-1 grid gap-0.5">
            {script.map((line, index) => (
              <LineView key={index} line={line} />
            ))}
            <div>
              $ <span className="cli-cursor" />
            </div>
          </div>
          <div className="col-start-1 row-start-1 grid content-start gap-0.5 text-foreground">
            {script.slice(0, shown).map((line, index) => (
              <LineView key={index} line={line} />
            ))}
            {typing?.kind === "command" ? (
              <div className="[overflow-wrap:anywhere]">
                <span className="text-muted-foreground">$ </span>
                {typing.text.slice(0, progress.chars)}
                <span className="cli-cursor" />
              </div>
            ) : (
              (done || shown === 0) && (
                <div>
                  <span className="text-muted-foreground">$ </span>
                  <span className="cli-cursor" />
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </figure>
  );
}

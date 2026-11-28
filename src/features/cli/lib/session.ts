/** One line of the scripted terminal session shown beside the steps. */
export type TerminalLine =
  | { kind: "command"; text: string }
  | { kind: "comment"; text: string }
  | { kind: "output"; text: string; tone: "ok" | "muted" };

/** The release the page shows in its pill; update with each CLI release. */
export const cliVersion = "v0.1.1";

const repoRaw = "https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main";

export const install = {
  unix: {
    label: "macOS／Linux",
    command: `curl -fsSL ${repoRaw}/install.sh | sh`,
    where: "~/.local/bin",
  },
  windows: {
    label: "Windows",
    command: `irm ${repoRaw}/install.ps1 | iex`,
    where: "%LOCALAPPDATA%\\Programs\\hsulab",
  },
} as const;
export type Platform = keyof typeof install;

/** The session, one group of lines per step (安裝, 登入, 開始, 交給 AI agent). */
export function sessionFor(name: string, platform: Platform): TerminalLine[][] {
  return [
    [
      { kind: "command", text: install[platform].command },
      { kind: "output", tone: "ok", text: `已核對校驗碼與簽章，安裝 hsulab ${cliVersion}` },
    ],
    [
      { kind: "command", text: "hsulab auth login" },
      { kind: "output", tone: "muted", text: "在瀏覽器核准 HsuLab CLI…" },
      { kind: "output", tone: "ok", text: `已登入 ${name}` },
    ],
    [
      { kind: "command", text: "hsulab site content create --file gpu-cluster.md" },
      { kind: "output", tone: "ok", text: "已建立草稿「升級 GPU 叢集」" },
    ],
    [
      { kind: "comment", text: "# agent 讀完提示詞後" },
      { kind: "command", text: "hsulab agent guide" },
      { kind: "output", tone: "muted", text: "使用指南：登入、內容檔、發布前先問你" },
      { kind: "command", text: "hsulab auth status" },
      { kind: "output", tone: "ok", text: `已登入 ${name}，等你寫下任務` },
    ],
  ];
}

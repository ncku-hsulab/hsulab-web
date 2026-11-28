/**
 * What a member pastes into an AI agent so it can use the hsulab CLI safely; the member
 * writes their task after the last line. Shared by the 總覽 strip and the 命令列工具 page.
 */
export const agentPrompt = `You can work on the HsuLab lab website and Portal through the \`hsulab\` CLI.

1. Run \`hsulab version\`. If it is missing, install it:
   macOS/Linux: curl -fsSL https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.sh | sh
   Windows (PowerShell): irm https://raw.githubusercontent.com/ncku-hsulab/hsulab-cli/main/install.ps1 | iex
2. Run \`hsulab agent guide\` and follow it. The same guide is at https://github.com/ncku-hsulab/hsulab-cli/blob/main/skills/hsulab/SKILL.md
3. Run \`hsulab auth status\`. If I am not signed in, ask me to run \`hsulab auth login\` myself. Never ask for or handle my passwords, codes or tokens.
4. Before you publish, delete, or change access or SSO settings, show me exactly what will change and wait for my OK.

My task:
`;

export const agentPromptLabel = "複製給 AI agent 的提示詞";

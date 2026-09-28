import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { useState } from "react";

/** Languages bundled in lowlight's "common" set, in the order people look for them. */
export const codeLanguages = [
  ["", "自動偵測"],
  ["plaintext", "純文字"],
  ["python", "Python"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["bash", "Shell / Bash"],
  ["json", "JSON"],
  ["xml", "HTML / XML"],
  ["css", "CSS"],
  ["sql", "SQL"],
  ["c", "C"],
  ["cpp", "C++"],
  ["csharp", "C#"],
  ["java", "Java"],
  ["go", "Go"],
  ["rust", "Rust"],
  ["r", "R"],
  ["yaml", "YAML"],
  ["markdown", "Markdown"],
  ["php", "PHP"],
  ["ruby", "Ruby"],
  ["kotlin", "Kotlin"],
  ["swift", "Swift"],
  ["diff", "Diff"],
] as const;

/** Code block with a language picker and copy button; highlighting comes from lowlight. */
export function CodeBlockView({ node, updateAttributes, editor }: NodeViewProps) {
  const language = typeof node.attrs.language === "string" ? node.attrs.language : "";
  const [copied, setCopied] = useState(false);
  const label = codeLanguages.find(([value]) => value === language)?.[1] ?? language;
  return (
    <NodeViewWrapper className="code-block" data-language={language || undefined}>
      <div className="code-block__bar" contentEditable={false}>
        <label className="code-block__language">
          <span className="sr-only">程式語言</span>
          <select
            value={language}
            disabled={!editor.isEditable}
            onChange={(event) => updateAttributes({ language: event.target.value || null })}
          >
            {codeLanguages.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
            {!codeLanguages.some(([value]) => value === language) && (
              <option value={language}>{label}</option>
            )}
          </select>
          <ChevronDown aria-hidden />
        </label>
        <button
          type="button"
          className="code-block__copy"
          onClick={() => {
            void navigator.clipboard?.writeText(node.textContent).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "已複製" : "複製"}
        </button>
      </div>
      <pre>
        <NodeViewContent<"code">
          as="code"
          className={language ? `language-${language}` : undefined}
        />
      </pre>
    </NodeViewWrapper>
  );
}

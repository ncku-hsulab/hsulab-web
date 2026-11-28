import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { Journey } from "@/features/analytics/lib/insights";
import type { PageRef } from "@/features/analytics/lib/page-ref";
import { pageText } from "../page-label";
import { Hint } from "./hint";

type FlowNode = {
  key: string;
  column: number;
  page: PageRef | null;
  value: number;
  y: number;
  height: number;
  inOffset: number;
  outOffset: number;
};
type FlowLink = {
  key: string;
  from: FlowNode;
  to: FlowNode;
  value: number;
  sy: number;
  ty: number;
  size: number;
};

const perColumn = 6;
const width = 760;
const nodeWidth = 10;
const gap = 14;

function layout(journeys: Journey[], height: number) {
  const columns = Math.max(2, ...journeys.map((journey) => journey.steps.length));
  // Busiest pages per column keep their own node; the rest share 其他.
  const totals = Array.from(
    { length: columns },
    () => new Map<string, { page: PageRef; value: number }>(),
  );
  for (const journey of journeys)
    journey.steps.forEach((step, column) => {
      const entry = totals[column]!.get(step.path) ?? { page: step, value: 0 };
      entry.value += journey.count;
      totals[column]!.set(step.path, entry);
    });
  const keep = totals.map(
    (map) =>
      new Set(
        [...map.values()]
          .sort((a, b) => b.value - a.value)
          .slice(0, perColumn)
          .map((entry) => entry.page.path),
      ),
  );
  const nodeKey = (column: number, path: string) =>
    `${column}:${keep[column]!.has(path) ? path : "其他"}`;
  const nodes = new Map<string, FlowNode>();
  const links = new Map<string, { from: string; to: string; value: number }>();
  for (const journey of journeys) {
    journey.steps.forEach((step, column) => {
      const key = nodeKey(column, step.path);
      const node = nodes.get(key) ?? {
        key,
        column,
        page: keep[column]!.has(step.path) ? step : null,
        value: 0,
        y: 0,
        height: 0,
        inOffset: 0,
        outOffset: 0,
      };
      node.value += journey.count;
      nodes.set(key, node);
      const next = journey.steps[column + 1];
      if (next) {
        const to = nodeKey(column + 1, next.path);
        const linkKey = `${key}>${to}`;
        const link = links.get(linkKey) ?? { from: key, to, value: 0 };
        link.value += journey.count;
        links.set(linkKey, link);
      }
    });
  }
  const byColumn = Array.from({ length: columns }, (_, column) =>
    [...nodes.values()]
      .filter((node) => node.column === column)
      .sort((a, b) => (a.page === null ? 1 : b.page === null ? -1 : b.value - a.value)),
  );
  const scale = Math.min(
    ...byColumn.map((list) => {
      const sum = list.reduce((total, node) => total + node.value, 0);
      return sum ? (height - gap * (list.length - 1)) / sum : Infinity;
    }),
  );
  for (const list of byColumn) {
    let y = 0;
    for (const node of list) {
      node.y = y;
      node.height = Math.max(3, node.value * scale);
      y += node.height + gap;
    }
  }
  const placed: FlowLink[] = [...links.entries()]
    .map(([key, link]) => ({
      key,
      from: nodes.get(link.from)!,
      to: nodes.get(link.to)!,
      value: link.value,
    }))
    .sort((a, b) => a.from.y - b.from.y || a.to.y - b.to.y)
    .map((link) => {
      const size = link.value * scale;
      const sy = link.from.y + link.from.outOffset + size / 2;
      link.from.outOffset += size;
      return { ...link, sy, ty: 0, size };
    })
    .sort((a, b) => a.to.y - b.to.y || a.from.y - b.from.y)
    .map((link) => {
      const ty = link.to.y + link.to.inOffset + link.size / 2;
      link.to.inOffset += link.size;
      return { ...link, ty };
    });
  return { columns, nodes: [...nodes.values()], links: placed };
}

const columnX = (column: number, columns: number) => (column / (columns - 1)) * (width - nodeWidth);

const shortName = (page: PageRef | null) => {
  const text = page ? pageText(page) : "其他頁面";
  const name = text.length > 22 ? `${text.slice(0, 21)}…` : text;
  // 首頁 in Chinese and in English are different pages; the language tells them apart.
  return page?.lang === "en" ? `${name} · EN` : name;
};

/**
 * Common journeys as a flow: each column is a step of a visit (first, second, third page)
 * and translucent ribbons carry how many visits went from one page to the next. Hover or
 * focus a ribbon or a page for its numbers.
 */
export function JourneyFlow({ journeys }: { journeys: Journey[] }) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const height = Math.max(220, Math.min(420, journeys.length * 34));
  const { columns, nodes, links } = layout(journeys, height);
  const lit = (link: FlowLink) =>
    !active || active === link.key || active === link.from.key || active === link.to.key;
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
      <div className="min-w-[640px]">
        <div className="mb-2 flex justify-between text-[11px] text-muted-foreground">
          {Array.from({ length: columns }, (_, column) => (
            <span key={column}>
              {["第一頁（入口）", "第二頁", "第三頁"][column] ?? `第 ${column + 1} 頁`}
            </span>
          ))}
        </div>
        <svg
          viewBox={`0 -4 ${width} ${height + 8}`}
          className="w-full overflow-visible"
          // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an SVG chart
          role="img"
          aria-label={`常見路徑：${journeys
            .slice(0, 5)
            .map(
              (journey) =>
                `${journey.steps.map((step) => pageText(step)).join(" → ")}（${journey.count} 次）`,
            )
            .join("；")}`}
        >
          {links.map((link, index) => {
            const x0 = columnX(link.from.column, columns) + nodeWidth;
            const x1 = columnX(link.to.column, columns);
            const mid = (x0 + x1) / 2;
            const d = `M${x0},${link.sy} C${mid},${link.sy} ${mid},${link.ty} ${x1},${link.ty}`;
            return (
              <Hint
                key={link.key}
                content={`${shortName(link.from.page)} → ${shortName(link.to.page)}：${link.value.toLocaleString("zh-TW")} 次造訪`}
              >
                <motion.path
                  d={d}
                  fill="none"
                  stroke="#2b7a52"
                  strokeWidth={Math.max(1.5, link.size)}
                  strokeOpacity={lit(link) ? (active === link.key ? 0.42 : 0.2) : 0.06}
                  tabIndex={0}
                  className="cursor-default outline-none [transition:stroke-opacity_160ms]"
                  onPointerEnter={() => setActive(link.key)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(link.key)}
                  onBlur={() => setActive(null)}
                  initial={reduced ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{
                    duration: 0.9,
                    delay: 0.15 + index * 0.03,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />
              </Hint>
            );
          })}
          {nodes.map((node) => {
            const x = columnX(node.column, columns);
            const last = node.column === columns - 1;
            const dim =
              active &&
              active !== node.key &&
              !links.some(
                (link) => link.key === active && (link.from === node || link.to === node),
              );
            return (
              <Hint
                key={node.key}
                content={`${node.page ? pageText(node.page) : "其他頁面"}：第 ${node.column + 1} 頁 ${node.value.toLocaleString("zh-TW")} 次`}
              >
                <g
                  tabIndex={0}
                  className="outline-none"
                  onPointerEnter={() => setActive(node.key)}
                  onPointerLeave={() => setActive(null)}
                  onFocus={() => setActive(node.key)}
                  onBlur={() => setActive(null)}
                  opacity={dim ? 0.4 : 1}
                >
                  <rect
                    x={x}
                    y={node.y}
                    width={nodeWidth}
                    height={node.height}
                    rx={3}
                    fill={node.page ? "#2b7a52" : "#a7a89d"}
                  />
                  <text
                    x={last ? x - 6 : x + nodeWidth + 6}
                    y={node.y + Math.min(node.height / 2, 9) + 4}
                    textAnchor={last ? "end" : "start"}
                    className="fill-foreground text-[11.5px] [paint-order:stroke] [stroke:var(--background)] [stroke-linejoin:round] [stroke-width:4px]"
                  >
                    {shortName(node.page)}
                    <tspan className="fill-muted-foreground"> {node.value}</tspan>
                  </text>
                </g>
              </Hint>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

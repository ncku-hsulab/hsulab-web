import { useState, type CSSProperties, type ReactNode } from "react";

/** The browser retains the outgoing pixels, never a second live router Outlet. */
export function RouteView({
  viewKey,
  depth,
  children,
}: {
  viewKey: string;
  depth: number;
  children: ReactNode;
}) {
  const [entry, setEntry] = useState({ key: viewKey, depth, direction: 0 });
  if (entry.key !== viewKey) {
    setEntry({ key: viewKey, depth, direction: Math.sign(depth - entry.depth) });
  }
  return (
    <div
      key={viewKey}
      data-view-key={viewKey}
      className="workspace-route-view min-h-full"
      style={
        {
          "--route-enter-x": `${entry.direction * 28}px`,
          "--route-enter-y": entry.direction === 0 ? "8px" : "0px",
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}

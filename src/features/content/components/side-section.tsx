import { type ReactNode } from "react";

export function SideSection({
  title,
  kicker,
  children,
}: {
  title: string;
  kicker?: string;
  children: ReactNode;
}) {
  return (
    <section className="post-aside">
      <h2>
        {kicker && <span>{kicker}</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}

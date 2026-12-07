import type { MouseEvent } from "react";
import "@/features/auth/styles/login-page.css";
import { Logo } from "@/features/brand/components/logo";

export type LoginAction = {
  label: string;
  href: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

/**
 * The website's sign-in page before handing off to the HsuLab single sign-on, used by the
 * public /login and by the workspace's own /workspace/sign-in.
 */
export function LoginPage({
  title,
  note,
  action,
  status,
  backExternal = false,
}: {
  title: string;
  note: string;
  action: LoginAction | null;
  /** A live line under the note (waiting for the sign-in window, a blocked popup). */
  status?: string | null;
  /** Inside the installed workspace the public site opens in the browser, not in the app. */
  backExternal?: boolean;
}) {
  return (
    <main className="login" aria-labelledby="login-title">
      {/* The lab's own identity, as on the homepage: mark, wordmark, affiliation. Static. */}
      <section className="login__brand" aria-hidden="true">
        <Logo tone="dark" animate className="login__mark" />
        <div>
          <p className="login__affiliation">國立成功大學 / 敏求智慧運算學院</p>
          <p className="login__wordmark">
            HSU<span>LAB.</span>
          </p>
        </div>
      </section>

      <section className="login__panel">
        <a
          className="login__back"
          href="/"
          {...(backExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          <span aria-hidden="true">←</span> 回到網站
        </a>
        <div className="login__form">
          <h1 id="login-title">{title}</h1>
          <p className="login__note">{note}</p>
          {action && (
            <a className="login__primary" href={action.href} onClick={action.onClick}>
              <span>{action.label}</span>
              <span className="login__arrow" aria-hidden="true">
                →
              </span>
            </a>
          )}
          <output className="login__status" aria-live="polite">
            {status}
          </output>
        </div>
        <p className="login__foot">HsuLab · Workspace</p>
      </section>
    </main>
  );
}

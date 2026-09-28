import "@/features/auth/styles/login-page.css";

/** The website's sign-in page before handing off to the HsuLab single sign-on. */
export function LoginPage({
  signedIn,
  loginHref,
  returnTo,
}: {
  signedIn: boolean;
  loginHref: string;
  returnTo: string;
}) {
  return (
    <main className="login" aria-labelledby="login-title">
      <div className="login__box">
        <a className="login__brand" href="/" aria-label="HsuLab 首頁">
          <span className="login__mark" aria-hidden="true">
            H
          </span>
          HSULAB
        </a>
        <h1 id="login-title">{signedIn ? "你已登入" : "登入網站管理"}</h1>
        <a className="login__primary" href={signedIn ? returnTo : loginHref}>
          {signedIn ? "進入網站管理" : "以 HsuLab 帳號登入"}
        </a>
        <a className="login__back" href="/">
          回到網站
        </a>
      </div>
    </main>
  );
}

/**
 * The installed app's head tags, shared by the workspace and its pages outside the layout
 * (sign-in, access): the same manifest and home-screen metadata on every page of the app.
 */
export function workspaceAppHead() {
  return {
    meta: [
      { name: "theme-color", content: "#f6f5f0" },
      // Installed from the Home Screen, iOS opens the workspace without browser chrome.
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "網站管理" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
    links: [
      { rel: "manifest", href: "/app/manifest.json" },
      { rel: "apple-touch-icon", href: "/app/apple-touch-icon.png" },
    ],
  };
}

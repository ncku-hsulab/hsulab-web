export const workspaceBadgesChanged = "workspace:badges-changed";

export function notifyWorkspaceBadgesChanged() {
  window.dispatchEvent(new Event(workspaceBadgesChanged));
}

import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader, setResponseHeader } from "@tanstack/react-start/server";
import { localeCookie, negotiateLocale } from "./locales";

/** Language for a visit to `/`: the saved choice, then the browser's preference. */
export const getPreferredLocale = createServerFn({ method: "GET" }).handler(() => {
  setResponseHeader("Vary", "Accept-Language, Cookie");
  return negotiateLocale(getCookie(localeCookie), getRequestHeader("accept-language") ?? null);
});

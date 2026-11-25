export const bookingCategories = ["PROGRESS", "PAPER", "MEETING", "OTHER"] as const;
export type BookingCategory = (typeof bookingCategories)[number];

/** Each category's name, and the subject it fills in when it is chosen. */
export const bookingCategory: Record<BookingCategory, { label: string; purpose: string }> = {
  PROGRESS: { label: "進度報告", purpose: "進度報告" },
  PAPER: { label: "論文討論", purpose: "論文討論" },
  MEETING: { label: "一般會議", purpose: "" },
  OTHER: { label: "其他", purpose: "" },
};

/** The subject after choosing a category: a template is replaced, typed text is kept. */
export function purposeFor(category: BookingCategory, purpose: string) {
  const current = purpose.trim();
  const untouched =
    !current || bookingCategories.some((key) => bookingCategory[key].purpose === current);
  return untouched ? bookingCategory[category].purpose : purpose;
}

/** Who reads what about a progress report; the server applies it in `peopleCalendars`. */
export const progressIsPublic =
  "進度報告會公開給實驗室成員：看得到主題、時間、地點和參加者；備註和連結只有參加者看得到。";

/** A meeting's name on a calendar, so its category does not depend on colour alone. */
export function meetingTitle(category: BookingCategory, purpose: string, people = "") {
  const { label } = bookingCategory[category];
  const name = category === "MEETING" || purpose.includes(label) ? purpose : `${label}：${purpose}`;
  return people ? `${name}・${people}` : name;
}

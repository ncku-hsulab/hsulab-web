type Version = { id: string; version: number };

/** A refresh can observe a later editor's save. Only the write receipt can authorize the next action. */
export function savedTarget(receipt: Version, refreshed: Version) {
  return receipt.id === refreshed.id && receipt.version === refreshed.version ? receipt : null;
}

export function publicationPreview(
  language: "zh" | "en",
  fields: {
    title: string;
    summary: string;
    progress: string;
    body: string;
    english: { titleEn: string; summaryEn: string; progressEn: string; bodyEn: string };
  },
) {
  const en = language === "en" ? fields.english : null;
  return {
    title: en?.titleEn.trim() || fields.title,
    summary: en?.summaryEn.trim() || fields.summary,
    progress: en?.progressEn.trim() || fields.progress,
    body: en?.bodyEn && en.bodyEn !== "<p></p>" ? en.bodyEn : fields.body,
  };
}

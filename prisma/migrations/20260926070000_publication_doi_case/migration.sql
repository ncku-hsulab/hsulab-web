CREATE UNIQUE INDEX "Publication_doi_ascii_case_key" ON "Publication"
  (translate("doi", 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'))
  WHERE "doi" IS NOT NULL;

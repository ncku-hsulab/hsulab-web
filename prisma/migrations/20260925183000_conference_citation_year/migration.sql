-- Springer cites this chapter as a 2025 MMM conference paper, although it first appeared online in 2024.
ALTER TYPE "PublicationType" RENAME VALUE 'BOOK_CHAPTER' TO 'CONFERENCE_PAPER';

UPDATE "Publication"
SET "year" = 2025, "updatedAt" = CURRENT_TIMESTAMP
WHERE "doi" = '10.1007/978-981-96-2064-7_21';

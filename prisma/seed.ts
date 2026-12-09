import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { ContentStatus, PrismaClient, PublicationType } from "../src/generated/prisma/client.js";
import { publicationSlugBase } from "../src/lib/public-slug";

config({ path: process.env.WEBSITE_ENV_FILE || ".env.local", quiet: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to seed the website database");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// Titles, types, years, venues, and ordered author names checked against the three supplied DOIs.
// No author is linked to Member without an explicit, verified identity match.
const papers = [
  {
    doi: "10.1038/s42003-025-07926-y",
    title:
      "StainAI: quantitative mapping of stained microglia and insights into brain-wide neuroinflammation and therapeutic effects in cardiac arrest",
    type: PublicationType.JOURNAL_ARTICLE,
    year: 2025,
    venue: "Communications Biology",
    authors: [
      "Chao-Hsiung Hsu",
      "Yi-Yu Hsu",
      "Be-Ming Chang",
      "Katherine Raffensperger",
      "Micah Kadden",
      "Hoai T. Ton",
      "Essiet-Adidiong Ette",
      "Stephen Lin",
      "Janiya Brooks",
      "Mark W. Burke",
      "Yih-Jing Lee",
      "Paul C. Wang",
      "Michael Shoykhet",
      "Tsang-Wei Tu",
    ],
  },
  {
    doi: "10.1007/978-981-96-2064-7_21",
    title: "Real-Time Action Detection in Volleyball Matches Using DETR Architecture",
    type: PublicationType.CONFERENCE_PAPER,
    year: 2025,
    venue: "MultiMedia Modeling (MMM 2025, Lecture Notes in Computer Science)",
    authors: ["Mu-Jan Shih", "Yi-Yu Hsu"],
  },
  {
    doi: "10.1093/database/baae069",
    title:
      "The overview of the BioRED (Biomedical Relation Extraction Dataset) track at BioCreative VIII",
    type: PublicationType.JOURNAL_ARTICLE,
    year: 2024,
    venue: "Database",
    authors: [
      "Rezarta Islamaj",
      "Po-Ting Lai",
      "Chih-Hsuan Wei",
      "Ling Luo",
      "Tiago Almeida",
      "Richard A. A Jonker",
      "Sofia I. R Conceição",
      "Diana F Sousa",
      "Cong-Phuoc Phan",
      "Jung-Hsien Chiang",
      "Jiru Li",
      "Dinghao Pan",
      "Wilailack Meesawad",
      "Richard Tzong-Han Tsai",
      "M. Janina Sarol",
      "Gibong Hong",
      "Airat Valiev",
      "Elena Tutubalina",
      "Shao-Man Lee",
      "Yi-Yu Hsu",
      "Mingjie Li",
      "Karin Verspoor",
      "Zhiyong Lu",
    ],
  },
] as const;

try {
  for (const paper of papers) {
    await prisma.publication.upsert({
      where: { doi: paper.doi },
      update: {},
      create: {
        slug: publicationSlugBase(paper, paper.doi),
        doi: paper.doi,
        doiVerifiedAt: new Date(),
        title: paper.title,
        type: paper.type,
        year: paper.year,
        venue: paper.venue,
        status: ContentStatus.PUBLISHED,
        showcased: true,
        publishedAt: new Date(),
        authors: {
          create: paper.authors.map((externalName, index) => ({
            position: index + 1,
            externalName,
          })),
        },
      },
    });
  }
  console.log(`Seeded or retained ${papers.length} verified publications`);
} finally {
  await prisma.$disconnect();
}

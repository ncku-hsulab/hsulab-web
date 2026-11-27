import { createFileRoute } from "@tanstack/react-router";
import { langOf } from "@/features/content/lib/post-route";
import { messages } from "@/lib/i18n/messages";
import { BrandPage } from "@/features/brand/pages/brand-page";
import { shareMeta } from "@/features/site/lib/share-meta";

export const Route = createFileRoute("/$lang/brand")({
  head: ({ params }) => {
    const t = messages[langOf(params.lang)];
    const title = `${t.brand.title} — HsuLab`;
    return {
      meta: [
        { title },
        { name: "description", content: t.brand.description },
        ...shareMeta({ title, description: t.brand.description, type: "website" }),
      ],
    };
  },
  component: BrandPage,
});

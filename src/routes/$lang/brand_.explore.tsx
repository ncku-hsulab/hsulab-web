import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$lang/brand_/explore")({
  beforeLoad: ({ params }) => {
    throw redirect({ href: `/${params.lang}/brand`, statusCode: 302 });
  },
});

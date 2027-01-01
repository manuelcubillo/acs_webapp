import Link from "next/link";
import { SiteShell } from "@/components/layout/SiteShell";
import { Container } from "@/components/ui/Container";
import { ROUTES } from "@/config/site";
import { NOT_FOUND } from "@/content/home";

export default function NotFound() {
  return (
    <SiteShell>
      <Container className="py-24">
        <h1 className="text-4xl">{NOT_FOUND.title}</h1>
        <p className="mt-4 text-lg">{NOT_FOUND.text}</p>
        <Link href={ROUTES.home} className="mt-6 inline-block font-semibold text-water underline underline-offset-4">
          {NOT_FOUND.link}
        </Link>
      </Container>
    </SiteShell>
  );
}

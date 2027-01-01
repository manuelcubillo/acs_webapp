import Link from "next/link";
import { PageHeading } from "@/components/layout/PageHeading";
import { Container } from "@/components/ui/Container";
import { ROUTES } from "@/config/site";
import { NOT_FOUND } from "@/content/home";

export default function NotFound() {
  return (
    <>
      <PageHeading>{NOT_FOUND.title}</PageHeading>
      <Container className="py-16">
        <p className="text-xl">{NOT_FOUND.text}</p>
        <Link
          href={ROUTES.home}
          className="mt-6 inline-block text-xl font-bold text-cobalt underline underline-offset-4"
        >
          {NOT_FOUND.link}
        </Link>
      </Container>
    </>
  );
}

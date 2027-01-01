import { Footer } from "./Footer";
import { Header } from "./Header";

/** Header, content and footer of every page of the first proposal. */
export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main id="contenido">{children}</main>
      <Footer />
    </>
  );
}

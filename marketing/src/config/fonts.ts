import localFont from "next/font/local";

/** Headlines: chunky and soft, like the figures. */
export const gabarito = localFont({
  src: "../assets/fonts/gabarito-latin.woff2",
  variable: "--font-gabarito",
  weight: "400 900",
  display: "swap",
});

/** Running text. */
export const onest = localFont({
  src: "../assets/fonts/onest-latin.woff2",
  variable: "--font-onest",
  weight: "100 900",
  display: "swap",
});

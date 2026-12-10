import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Brand Compliance AI",
  description: "Marketing asset review: the maker uploads, AI scores, a checker reviews, an admin releases for print.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

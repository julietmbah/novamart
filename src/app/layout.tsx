import type { Metadata } from "next";
import { Manrope, Inter } from "next/font/google";
import "./globals.css";
import ShoppingSync from "@/components/cart/shopping-sync";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "NovaMart | Shop Smarter, Live Better",
    template: "%s | NovaMart",
  },

  description:
    "Discover electronics, fashion, beauty and home essentials at NovaMart.",

  applicationName: "NovaMart",
  ...(process.env.NOVAMART_PUBLIC_RELEASE_APPROVED === "true"
    ? { robots: { index: false, follow: false } }
    : {}),
};

// Apply the saved theme before the browser paints the page.
const themeScript = `
  try {
    var theme = localStorage.getItem("novamart-theme");

    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.theme = theme;
    }
  } catch (_) {}
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${manrope.variable} ${inter.variable} h-full antialiased`}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: themeScript,
          }}
        />
      </head>

      <body className="min-h-full flex flex-col">
        {process.env.NOVAMART_PUBLIC_RELEASE_APPROVED === "true" && (
          <p className="nm-topline" style={{ justifyContent: "center", textAlign: "center" }}>
            NovaMart preview store · Sample catalogue only. Orders and payments are not available.
          </p>
        )}
        <ShoppingSync />
        {children}
      </body>
    </html>
  );
}
import styles from "./auth-fields.module.css";
import AuthProductImage, { type AuthPhoto } from "./auth-product-image";
import type { ReactNode } from "react";
import { ShoppingBag } from "lucide-react";
import Navbar from "@/components/shared/navbar";

type AuthLayoutProps = {
  title: string;
  description: string;
  children: ReactNode;
  variant: "register" | "login";
  images: readonly [AuthPhoto, AuthPhoto, AuthPhoto];
};

export default function AuthLayout({ title, description, children, variant, images }: AuthLayoutProps) {
  const isLogin = variant === "login";
  return (
    <div id="top" className="nm-store flex min-h-dvh flex-col bg-background">
      <Navbar />
      <main id="main-content" tabIndex={-1} className="flex flex-1 items-center justify-center px-3 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="grid w-full max-w-6xl min-w-0 overflow-hidden rounded-2xl border border-border bg-surface shadow-sm lg:grid-cols-2 lg:rounded-3xl">
          <aside className="hidden min-w-0 flex-col justify-center bg-seafoam p-8 lg:flex xl:p-12">
            <div className="mb-6">
              <span className="text-xs font-bold tracking-widest text-primary">{isLogin ? "GOOD TO SEE YOU AGAIN" : "WELCOME TO NOVAMART"}</span>
              <h2 className="mt-4 font-heading text-4xl leading-tight font-extrabold tracking-tight text-foreground xl:text-5xl">
                {isLogin ? "Your favourites" : "Your shopping journey"}<span className="block text-primary">{isLogin ? "are waiting." : "starts here."}</span>
              </h2>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-muted">{isLogin ? "Pick up where you left off and explore something new." : "Discover more, find your favourites and enjoy a better way to shop for your everyday essentials."}</p>
            </div>
            <div className="grid grid-cols-2 gap-3" aria-hidden="true">
              <div className="relative col-span-2 aspect-video overflow-hidden rounded-2xl">
                <AuthProductImage key={images[0]} name={images[0]} wide />
              </div>
              <div className="relative aspect-video overflow-hidden rounded-xl">
                <AuthProductImage key={images[1]} name={images[1]} />
              </div>
              <div className="relative aspect-video overflow-hidden rounded-xl">
                <AuthProductImage key={images[2]} name={images[2]} />
              </div>
            </div>
            <p className="mt-6 text-sm font-medium text-primary">Shop smarter. Live better.</p>
          </aside>
          <section className="flex min-w-0 items-center justify-center p-4 sm:p-8 lg:p-10 xl:p-12">
            <div className={`w-full max-w-md min-w-0 ${styles.formContent}`}>
              <div className="mb-6 sm:mb-8">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-seafoam text-primary"><ShoppingBag size={24} aria-hidden="true" /></div>
                <h1 className="font-heading text-2xl leading-tight font-extrabold tracking-tight text-foreground sm:text-3xl">{title}</h1>
                <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
              </div>
              {children}
            </div>
          </section>
        </div>
      </main>
      <footer className="px-4 py-5 text-center text-xs text-muted sm:text-sm">© 2026 NovaMart. All rights reserved.</footer>
    </div>
  );
}

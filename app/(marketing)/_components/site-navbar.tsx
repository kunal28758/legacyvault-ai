"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu } from "lucide-react";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const links = [
  { href: "/#capabilities", label: "Capabilities" },
  { href: "/#flow", label: "Lifecycle" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#security", label: "Security" },
  { href: "/#plans", label: "Plans" },
  { href: "/#faq", label: "FAQ" },
];

function AccountActions({ isSignedIn }: { isSignedIn: boolean }) {
  if (isSignedIn) {
    return (
      <Link href="/dashboard" className={buttonVariants({ size: "sm" })}>
        Open dashboard
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    );
  }
  return (
    <>
      <Link
        href="/sign-in"
        className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        Sign in
      </Link>
      <Link href="/sign-up" className={buttonVariants({ size: "sm" })}>
        Create account
        <ArrowRight className="size-3.5" aria-hidden />
      </Link>
    </>
  );
}

/**
 * Quiet sticky marketing header: logo, inline links, theme toggle, one text
 * link and one primary CTA. Drops the unauthenticated system-status API poll
 * so landing pages paint fast without extra serverless requests.
 */
export function SiteNavbar({ isSignedIn }: { isSignedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const accountActions = <AccountActions isSignedIn={isSignedIn} />;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,border-color] duration-150",
        scrolled
          ? "border-b border-border bg-background/90 backdrop-blur-md"
          : "border-b border-transparent bg-background",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <BrandLogo />
        <nav aria-label="Site" className="hidden items-center gap-1 lg:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-1.5 lg:flex">
          <ThemeToggle />
          {accountActions}
        </div>
        <div className="flex items-center gap-1 lg:hidden">
          <ThemeToggle />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Open menu" />}>
              <Menu />
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[85vw] max-w-xs gap-4 border-sidebar-border bg-sidebar p-5"
            >
              <SheetHeader className="p-0">
                <SheetTitle>Menu</SheetTitle>
                <SheetDescription className="sr-only">Site navigation</SheetDescription>
              </SheetHeader>
              <nav aria-label="Site" className="flex flex-col gap-1">
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center rounded-lg px-3 py-2 text-base font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
                {isSignedIn ? (
                  <Link
                    href="/dashboard"
                    onClick={() => setOpen(false)}
                    className={cn(buttonVariants({ size: "lg" }), "w-full justify-center")}
                  >
                    Open dashboard
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/sign-up"
                      onClick={() => setOpen(false)}
                      className={cn(buttonVariants({ size: "lg" }), "w-full justify-center")}
                    >
                      Create account
                      <ArrowRight className="size-4" aria-hidden />
                    </Link>
                    <Link
                      href="/sign-in"
                      onClick={() => setOpen(false)}
                      className={cn(
                        buttonVariants({ size: "lg", variant: "outline" }),
                        "w-full justify-center",
                      )}
                    >
                      Sign in
                    </Link>
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

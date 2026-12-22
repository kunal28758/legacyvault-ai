"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Menu } from "lucide-react";

import { SystemStatusIndicator } from "@/components/layout/system-status-indicator";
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
      <Link href="/dashboard" className={buttonVariants()}>
        Open dashboard
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    );
  }
  return (
    <>
      <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>
        Sign in
      </Link>
      <Link href="/sign-up" className={buttonVariants()}>
        Create account
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </>
  );
}

/**
 * Sticky landing navbar. Auth state arrives from the Server Component layout,
 * keeping the landing bundle free of Clerk's client JS runtime.
 */
export function SiteNavbar({ isSignedIn }: { isSignedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const accountActions = <AccountActions isSignedIn={isSignedIn} />;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,border-color,box-shadow,padding] duration-300",
        scrolled
          ? "border-b border-glass-border bg-background/65 shadow-[0_10px_36px_-18px_oklch(0_0_0/0.55)] backdrop-blur-2xl backdrop-saturate-[180%] lg:border-b-0 lg:bg-transparent lg:px-4 lg:pt-2.5 lg:pb-1 lg:shadow-none lg:backdrop-blur-none"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div
        className={cn(
          "mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 transition-[border-radius,background-color,box-shadow,border-color] duration-300 sm:px-6",
          scrolled && "lg:h-14 lg:rounded-full lg:px-5 lg:glass-strong",
        )}
      >
        <BrandLogo />
        <nav
          aria-label="Site"
          className={cn(
            "hidden items-center gap-0.5 rounded-full p-1 lg:flex",
            !scrolled && "liquid-pill",
          )}
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-[color,background-color,box-shadow] outline-none hover:bg-background/70 hover:text-foreground hover:shadow-[inset_0_1px_0_0_var(--glass-specular)] focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <SystemStatusIndicator className="mr-1" />
          <ThemeToggle />
          {accountActions}
        </div>
        <div className="flex items-center gap-1 lg:hidden">
          <SystemStatusIndicator compact />
          <ThemeToggle />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Open menu" />}>
              <Menu />
            </SheetTrigger>
            <SheetContent
              side="right"
              className="w-[85vw] max-w-xs gap-4 border-sidebar-border p-5 glass-strong"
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
                    className="flex min-h-11 items-center rounded-lg px-3 py-2.5 text-base font-medium hover:bg-muted"
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>
              <div className="mt-auto flex flex-col gap-2 border-t border-border pt-4">
                {accountActions}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

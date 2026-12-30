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

function AccountActions({
  isSignedIn,
  onNavigate,
}: {
  isSignedIn: boolean;
  onNavigate?: () => void;
}) {
  if (isSignedIn) {
    return (
      <Link href="/dashboard" prefetch={false} onClick={onNavigate} className={buttonVariants()}>
        Open dashboard
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    );
  }
  return (
    <>
      <Link
        href="/sign-in"
        prefetch={false}
        onClick={onNavigate}
        className={buttonVariants({ variant: "ghost" })}
      >
        Sign in
      </Link>
      <Link href="/sign-up" prefetch={false} onClick={onNavigate} className={buttonVariants()}>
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
  const mobileAccountActions = (
    <AccountActions isSignedIn={isSignedIn} onNavigate={() => setOpen(false)} />
  );

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[background-color,border-color] duration-200",
        scrolled
          ? "border-b border-glass-border bg-background/60 backdrop-blur-[6px] backdrop-saturate-[125%]"
          : "border-b border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <BrandLogo />
        <nav
          aria-label="Site"
          className={cn(
            "hidden items-center gap-0.5 rounded-lg p-1 lg:flex",
            !scrolled && "liquid-pill",
          )}
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-background/45 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1 lg:gap-2">
          <SystemStatusIndicator compact className="lg:mr-1" />
          <ThemeToggle />
          <div className="hidden items-center gap-2 lg:flex">{accountActions}</div>
          <div className="lg:hidden">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Open menu" />}>
                <Menu />
              </SheetTrigger>
              <SheetContent
                side="right"
                className="w-[85vw] max-w-xs gap-4 border-sidebar-border p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] glass-strong"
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
                  {mobileAccountActions}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
      <div
        aria-hidden
        className="pointer-events-none h-[2px] w-full scroll-progress-bar bg-gradient-to-r from-brand-blue via-brand-cyan to-success/75"
      />
    </header>
  );
}

import Link from "next/link";

import { BrandLogo } from "@/components/shared/brand-logo";

const columns = [
  {
    title: "Product",
    links: [
      { label: "Why LegacyVault", href: "/#why" },
      { label: "Capabilities", href: "/#capabilities" },
      { label: "Document lifecycle", href: "/#flow" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Security", href: "/#security" },
      { label: "Access & roles", href: "/#roles" },
      { label: "Plans", href: "/#plans" },
      { label: "FAQ", href: "/#faq" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", href: "/sign-in" },
      { label: "Create account", href: "/sign-up" },
      { label: "Dashboard", href: "/dashboard" },
      { label: "Emergency Packet", href: "/emergency-packet" },
      { label: "Digital Playbook", href: "/playbook" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative border-t border-glass-border">
      {/* A single blue hairline ties the footer to the rest of the page without
          adding a heavy divider. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent"
      />
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-6 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="space-y-4">
          <BrandLogo />
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">
            Organize, protect, and pass on your legacy to the people you trust.
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <p className="text-sm font-semibold">{column.title}</p>
            <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="inline-block py-1 hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-glass-border">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-4">
            <p>© {new Date().getFullYear()} LegacyVault AI</p>
            <a href="#" className="transition-colors hover:text-foreground">
              Back to top
            </a>
          </div>
          <p className="max-w-xl">
            Informational only — LegacyVault AI is not a law firm and does not provide legal advice.
          </p>
        </div>
      </div>
    </footer>
  );
}

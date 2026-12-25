"use client";

import { useState } from "react";
import { Check, ChevronDown, Link2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

/**
 * Interactive FAQ list with keyboard-accessible disclosure, expand/collapse all
 * toggle, and direct shareable anchor copy.
 */
export function FaqList({ items }: { items: FaqItem[] }) {
  const [openIds, setOpenIds] = useState<string[]>([items[0]?.id ?? ""]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const allExpanded = openIds.length === items.length;

  const toggleAll = () => {
    setOpenIds(allExpanded ? [] : items.map((item) => item.id));
  };

  const toggleOne = (id: string, isOpen: boolean) => {
    setOpenIds((prev) =>
      isOpen ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((item) => item !== id),
    );
  };

  const copyLink = async (id: string) => {
    const url = `${window.location.origin}/#${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      toast.success("Link copied");
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={toggleAll}>
          {allExpanded ? "Collapse all" : "Expand all"}
        </Button>
      </div>
      <div className="divide-y divide-glass-border rounded-2xl border border-glass-border bg-surface/50 glass">
        {items.map((faq) => {
          const isOpen = openIds.includes(faq.id);
          return (
            <details
              key={faq.id}
              id={faq.id}
              open={isOpen}
              onToggle={(event) => toggleOne(faq.id, event.currentTarget.open)}
              className={cn(
                "group scroll-mt-24 border-l-2 px-5 transition-colors duration-200",
                isOpen ? "border-l-success bg-success/[0.03]" : "border-l-transparent",
              )}
            >
              <summary className="flex list-none items-center justify-between gap-4 py-4 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:text-[15px] [&::-webkit-details-marker]:hidden">
                <span>{faq.question}</span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform duration-150",
                    isOpen && "rotate-180",
                  )}
                  aria-hidden
                />
              </summary>
              <div className="flex items-start justify-between gap-4 pb-5">
                <p className="max-w-2xl text-sm leading-6 text-muted-foreground">{faq.answer}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Copy link to: ${faq.question}`}
                  onClick={() => void copyLink(faq.id)}
                  className="size-10 shrink-0 text-muted-foreground hover:text-foreground md:size-7"
                >
                  {copiedId === faq.id ? (
                    <Check className="size-3.5 text-success" aria-hidden />
                  ) : (
                    <Link2 className="size-3.5" aria-hidden />
                  )}
                </Button>
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

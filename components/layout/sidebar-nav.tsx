"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ADMIN_NAV_GROUP, NAV_GROUPS, isActivePath } from "@/components/layout/nav-config";
import { useProfile } from "@/hooks/use-profile";
import { cn } from "@/lib/utils";

interface SidebarNavProps {
  collapsed?: boolean;
  onNavigate?: () => void;
  badges?: Record<string, number>;
}

/**
 * Grouped navigation list shared by the desktop sidebar and the mobile sheet.
 * Quiet surface step + crisp hairline rail marks the active route without glows.
 */
export function SidebarNav({ collapsed = false, onNavigate, badges = {} }: SidebarNavProps) {
  const pathname = usePathname();
  // The operator section appears only for an operator; the route and every
  // endpoint behind it check the role again on the server.
  const profile = useProfile();
  const groups =
    profile.data?.role === "SUPER_ADMIN" ? [...NAV_GROUPS, ADMIN_NAV_GROUP] : NAV_GROUPS;

  return (
    <nav aria-label="Primary" className="flex flex-col gap-5">
      {groups.map((group) => (
        <div key={group.label ?? "root"} className="space-y-1">
          {group.label && !collapsed && (
            <p className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
          )}
          {group.label && collapsed && (
            <div className="mx-3 mb-2 h-px bg-sidebar-border" aria-hidden />
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActivePath(pathname, item.href);
              const badge = badges[item.href];
              const link = (
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150 outline-none",
                    "focus-visible:ring-2 focus-visible:ring-sidebar-ring/60",
                    active
                      ? "bg-sidebar-accent text-sidebar-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                    collapsed && "justify-center px-0",
                  )}
                >
                  {active && (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full",
                        item.ai ? "bg-brand-purple" : "bg-primary",
                      )}
                    />
                  )}
                  <item.icon
                    className={cn(
                      "size-4 shrink-0 transition-colors duration-150",
                      active
                        ? item.ai
                          ? "text-brand-purple"
                          : "text-foreground"
                        : item.ai
                          ? "text-brand-purple/80"
                          : "text-muted-foreground group-hover:text-foreground",
                    )}
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  {badge ? (
                    <span
                      className={cn(
                        "font-mono text-xs font-medium text-primary tabular-nums",
                        collapsed &&
                          "absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] text-primary-foreground",
                      )}
                      aria-label={`${badge} unread`}
                    >
                      {badge > 9 ? "9+" : badge}
                    </span>
                  ) : null}
                </Link>
              );
              return (
                <li key={item.href}>
                  {collapsed ? (
                    <Tooltip>
                      <TooltipTrigger render={link} />
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

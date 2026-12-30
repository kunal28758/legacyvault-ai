"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { UserButton, useClerk } from "@clerk/nextjs";
import {
  Bell,
  ChevronRight,
  ChevronsUpDown,
  LogOut,
  Menu,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserRound,
} from "lucide-react";

import { clerkUserButtonAppearanceFor } from "@/app/(auth)/_components/clerk-appearance";
import { GlobalSearch } from "@/components/layout/global-search";

const GlobalVoiceCopilot = dynamic(
  () => import("@/components/ai/global-voice-copilot").then((m) => m.GlobalVoiceCopilot),
  { ssr: false },
);
import { PAGE_TITLES, breadcrumbsFor } from "@/components/layout/nav-config";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { SystemStatusIndicator } from "@/components/layout/system-status-indicator";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PageTransition } from "@/components/shared/page-transition";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIdleTimeout } from "@/hooks/use-idle-timeout";
import { useUnreadCount } from "@/hooks/use-notifications";
import { useProfile, useUpdatePreferences } from "@/hooks/use-profile";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface ShellUser {
  name: string;
  email: string | null;
  imageUrl: string | null;
}

interface AppShellProps {
  user: ShellUser;
  /** Clerk is configured on this deployment (renders the real account menu). */
  clerkEnabled: boolean;
  children: React.ReactNode;
}

/**
 * Authenticated application shell: collapsible glass sidebar with grouped
 * navigation and the account card (desktop), sheet navigation (mobile), and a
 * header with breadcrumbs, global search, security state, system status,
 * notifications and the account menu.
 */
export function AppShell({ user, clerkEnabled, children }: AppShellProps) {
  const pathname = usePathname();
  const { resolvedTheme } = useTheme();
  const unreadQuery = useUnreadCount();
  const profile = useProfile();
  const updatePreferences = useUpdatePreferences();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [voiceCopilotOpen, setVoiceCopilotOpen] = useState(false);
  const [copilotMounted, setCopilotMounted] = useState(false);
  const clerkMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const clerkMode = clerkMounted && resolvedTheme === "light" ? "light" : "dark";
  // Honours the idle sign-out the person chose in Settings (FR-A008).
  useIdleTimeout();

  useEffect(() => {
    if (copilotMounted || pathname === "/ai") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === ".") {
        event.preventDefault();
        setCopilotMounted(true);
        setVoiceCopilotOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [copilotMounted, pathname]);

  const compact =
    (profile.data?.preferences as { compactSidebar?: boolean } | undefined)?.compactSidebar ??
    false;
  const unread = unreadQuery.data?.count ?? 0;
  const badges: Record<string, number> = unread ? { "/notifications": unread } : {};
  const crumbs = breadcrumbsFor(pathname);
  const title = PAGE_TITLES[pathname] ?? crumbs.at(-1)?.label ?? "LegacyVault";
  const toggleCompact = () =>
    updatePreferences.mutate({
      preferences: { ...(profile.data?.preferences ?? {}), compactSidebar: !compact },
    });

  return (
    <div className="relative flex min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3.5 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:outline-none"
      >
        Skip to main content
      </a>
      {/* Ambient light: a faint blue wash from the top of the workspace. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-gradient-surface" />

      {/* Desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 z-20 hidden h-dvh shrink-0 flex-col border-r border-glass-border bg-sidebar/55 backdrop-blur-[6px] backdrop-saturate-[125%] transition-[width] duration-200 ease-out motion-reduce:transition-none lg:flex",
          compact ? "w-[76px]" : "w-[264px]",
        )}
      >
        <div
          className={cn(
            "flex h-16 items-center justify-between gap-2 px-4",
            compact && "justify-center px-0",
          )}
        >
          <BrandLogo href="/" compact={compact} />
          {!compact && (
            <CollapseButton compact={compact} onToggle={toggleCompact} className="-mr-1" />
          )}
        </div>
        <ScrollArea className="min-h-0 flex-1 px-3 pt-2 pb-4">
          <SidebarNav collapsed={compact} badges={badges} />
        </ScrollArea>
        <div className={cn("p-3", compact && "flex flex-col items-center gap-2")}>
          {compact && <CollapseButton compact={compact} onToggle={toggleCompact} />}
          <AccountMenu user={user} clerkEnabled={clerkEnabled} compact={compact} />
        </div>
      </aside>

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-glass-border bg-background/60 px-3 backdrop-blur-[6px] backdrop-saturate-[125%] sm:gap-3 sm:px-6">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -bottom-px h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent"
          />
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Open navigation"
                />
              }
            >
              <Menu />
            </SheetTrigger>
            <SheetContent
              side="left"
              className="w-[86vw] max-w-[300px] gap-0 border-sidebar-border bg-sidebar p-0"
            >
              <SheetHeader className="h-16 justify-center px-4">
                <BrandLogo href="/" />
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <SheetDescription className="sr-only">Primary product navigation</SheetDescription>
              </SheetHeader>
              <ScrollArea className="min-h-0 flex-1 px-3 py-2">
                <SidebarNav badges={badges} onNavigate={() => setMobileOpen(false)} />
              </ScrollArea>
              <div className="flex items-center justify-between gap-2 border-t border-sidebar-border px-3 pt-2.5 pb-1">
                <SystemStatusIndicator compact />
                <ThemeToggle />
              </div>
              <div className="p-3 pt-2">
                <AccountMenu user={user} clerkEnabled={clerkEnabled} />
              </div>
            </SheetContent>
          </Sheet>

          <div className="min-w-0 flex-1 md:w-40 md:flex-none xl:w-60">
            <nav
              aria-label="Breadcrumb"
              className="hidden items-center gap-1 text-xs text-muted-foreground md:flex"
            >
              <Link href="/" prefetch={false} className="transition-colors hover:text-foreground">
                Home
              </Link>
              {crumbs.map((crumb, index) => (
                <span key={crumb.href} className="flex min-w-0 items-center gap-1">
                  <ChevronRight className="size-3 shrink-0 opacity-60" aria-hidden />
                  {index === crumbs.length - 1 ? (
                    <span aria-current="page" className="truncate font-medium text-foreground">
                      {crumb.label}
                    </span>
                  ) : (
                    <Link
                      href={crumb.href}
                      prefetch={false}
                      className="truncate transition-colors hover:text-foreground"
                    >
                      {crumb.label}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
            <p className="truncate font-heading text-[15px] font-semibold md:hidden">{title}</p>
          </div>

          <div className="shrink-0 md:flex md:min-w-0 md:flex-1 md:justify-center">
            <GlobalSearch />
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {pathname !== "/ai" && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="sm:hidden"
                aria-label={voiceCopilotOpen ? "Close Voice Copilot" : "Open Voice Copilot"}
                aria-expanded={voiceCopilotOpen}
                onClick={() => {
                  setCopilotMounted(true);
                  setVoiceCopilotOpen((prev) => !prev);
                }}
              >
                <Mic className="size-4 text-brand-purple" aria-hidden />
              </Button>
            )}
            <SecurityChip mfaEnabled={profile.data?.mfaEnabled} />
            <SystemStatusIndicator compact className="hidden sm:flex" />
            <ThemeToggle className="hidden sm:inline-flex" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="relative"
                    aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
                    nativeButton={false}
                    render={<Link href="/notifications" prefetch={false} />}
                  />
                }
              >
                <Bell />
                {unread > 0 && (
                  <span
                    aria-hidden
                    className="absolute top-1 right-1 flex h-4 min-w-4 animate-in items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground ring-2 ring-background duration-300 zoom-in-50"
                  >
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </TooltipTrigger>
              <TooltipContent side="bottom">Notifications</TooltipContent>
            </Tooltip>

            {clerkEnabled && clerkMounted ? (
              <span className="ml-1 flex size-9 items-center justify-center">
                <UserButton
                  appearance={clerkUserButtonAppearanceFor(clerkMode)}
                  userProfileUrl="/settings"
                  userProfileMode="navigation"
                />
              </span>
            ) : (
              <Avatar size="sm" className="ml-1">
                {user.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
                <AvatarFallback>{initials(user.name)}</AvatarFallback>
              </Avatar>
            )}
          </div>
        </header>

        <main
          id="main"
          className="relative flex flex-1 flex-col px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8"
        >
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col">
            <PageTransition>{children}</PageTransition>
          </div>
        </main>
        {copilotMounted ? (
          <GlobalVoiceCopilot open={voiceCopilotOpen} onOpenChange={setVoiceCopilotOpen} />
        ) : (
          pathname !== "/ai" && (
            <div className="fixed right-4 bottom-4 z-40 hidden sm:block">
              <Button
                type="button"
                onClick={() => {
                  setCopilotMounted(true);
                  setVoiceCopilotOpen(true);
                }}
                aria-expanded={false}
                aria-label="Open Voice Copilot"
                title="Voice Copilot (Ctrl+. / Cmd+.)"
                className="h-11 gap-2 rounded-full bg-gradient-ai px-4 text-white shadow-glow-purple ring-1 ring-white/20 transition-transform hover:-translate-y-0.5 hover:brightness-110"
              >
                <Mic className="size-4" aria-hidden />
                <span className="text-xs font-semibold">Speak AI</span>
              </Button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function CollapseButton({
  compact,
  onToggle,
  className,
}: {
  compact: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const label = compact ? "Expand sidebar" : "Collapse sidebar";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn("text-muted-foreground", className)}
            aria-label={label}
            aria-pressed={compact}
            onClick={onToggle}
          />
        }
      >
        {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Account health at a glance: whether a second factor protects the sign-in. */
function SecurityChip({ mfaEnabled }: { mfaEnabled: boolean | undefined }) {
  if (mfaEnabled === undefined) {
    return (
      <span
        aria-hidden
        className="hidden h-8 w-[74px] animate-pulse rounded-full border border-border/60 bg-surface/40 xl:flex"
      />
    );
  }
  const Icon = mfaEnabled ? ShieldCheck : ShieldAlert;
  return (
    <Link
      href={mfaEnabled ? "/security-center" : "/settings?tab=security"}
      prefetch={false}
      aria-label={
        mfaEnabled
          ? "Security: two-factor authentication is on"
          : "Security: two-factor authentication is off"
      }
      className={cn(
        "hidden h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 xl:flex",
        mfaEnabled
          ? "border-success/25 bg-success/10 text-success hover:bg-success/15"
          : "border-warning/30 bg-warning/10 text-warning hover:bg-warning/15",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {mfaEnabled ? "2FA on" : "2FA off"}
    </Link>
  );
}

function AccountMenu({
  user,
  clerkEnabled,
  compact = false,
}: {
  user: ShellUser;
  clerkEnabled: boolean;
  compact?: boolean;
}) {
  const avatar = (
    <Avatar size="sm" className="ring-2 ring-primary/25">
      {user.imageUrl && <AvatarImage src={user.imageUrl} alt="" />}
      <AvatarFallback className="bg-primary/15 font-semibold text-primary">
        {initials(user.name)}
      </AvatarFallback>
    </Avatar>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="Account menu"
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border border-sidebar-border bg-sidebar-accent/40 p-2 text-left transition-colors outline-none hover:border-primary/30 hover:bg-sidebar-accent focus-visible:ring-3 focus-visible:ring-ring/50",
              compact && "w-auto justify-center rounded-full border-transparent bg-transparent p-1",
            )}
          />
        }
      >
        {avatar}
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {user.email ?? "Signed in"}
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
            <p className="truncate text-xs">{user.email ?? "Signed in"}</p>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href="/settings" prefetch={false} />}>
            <UserRound /> Profile
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/security-center" prefetch={false} />}>
            <ShieldCheck /> Security
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/settings?tab=preferences" prefetch={false} />}>
            <Settings /> Preferences
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {clerkEnabled ? (
          <SignOutItem />
        ) : (
          <DropdownMenuItem disabled>
            <LogOut /> Sign out
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Rendered only when Clerk is configured, so `useClerk` always has its provider. */
function SignOutItem() {
  const clerk = useClerk();
  const queryClient = useQueryClient();
  return (
    <DropdownMenuItem
      variant="destructive"
      onClick={() => {
        queryClient.clear();
        void clerk.signOut({ redirectUrl: "/" });
      }}
    >
      <LogOut /> Sign out
    </DropdownMenuItem>
  );
}

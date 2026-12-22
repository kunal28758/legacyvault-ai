"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Download,
  FileText,
  Gem,
  Languages,
  Lock,
  MailCheck,
  Play,
  ScrollText,
  ShieldCheck,
  Video,
} from "lucide-react";

const ZkDecryptDialog = dynamic(
  () => import("@/components/documents/zk-decrypt-dialog").then((m) => m.ZkDecryptDialog),
  { ssr: false },
);
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiClient } from "@/lib/client/api-client";
import {
  PORTAL_LOCALE_LABELS,
  PORTAL_LOCALE_STORAGE_KEY,
  PORTAL_TRANSLATIONS,
  type PortalLocale,
} from "@/lib/client/portal-i18n";
import { isZeroKnowledgeFileName } from "@/lib/client/zk-crypto";
import { formatBytes, formatDateTime } from "@/lib/format";
import { PLAN_SECTION_TITLES } from "@/lib/legacy-plan/completeness";
import type { PlanSectionKey } from "@/lib/types/legacy-plan";

/**
 * What a beneficiary sees.
 *
 * The token is exchanged once, on arrival, and the URL is rewritten without it.
 * Everything after that runs on the access cookie, which the browser sends only
 * to `/api/v1/access`. Nothing here can change anything: there is no write on
 * this surface at all.
 */
interface Summary {
  ownerName: string;
  beneficiaryName: string;
  grantType: "DIRECT_SHARE" | "DMS_RELEASE" | "EMERGENCY_ACCESS";
  expiresAt: string;
  issuedAt: string;
  verifiedAt: string | null;
  counts: { documents: number; assets: number; videos: number; planSections: number };
}

interface Challenge {
  verificationRequired: true;
  sentTo: string;
  codeExpiresAt: string;
}

interface Resources {
  grant: Summary;
  documents: { id: string; name: string; mimeType: string; sizeBytes: number }[];
  assets: { id: string; type: string; name: string; category: string }[];
  videos: { id: string; title: string; description: string | null; mimeType: string }[];
  planSections: { key: string; available: boolean }[];
}

interface SignedAccess {
  url: string;
  expiresAt: string;
  name: string;
  mimeType: string;
}

function takeLinkSecret(): string | null {
  const secret =
    new URLSearchParams(window.location.hash.slice(1)).get("t") ??
    new URLSearchParams(window.location.search).get("t");
  if (window.location.hash || window.location.search) {
    window.history.replaceState(null, "", window.location.pathname);
  }
  return secret;
}

function readStoredLocale(): PortalLocale {
  if (typeof window === "undefined") return "en";
  try {
    const saved = window.localStorage.getItem(PORTAL_LOCALE_STORAGE_KEY);
    if (saved === "en" || saved === "hi" || saved === "hinglish") return saved;
  } catch {
    // Ignore storage access errors in private browsing.
  }
  return "en";
}

const LOCALE_EVENT = "legacyvault-portal-locale";

function subscribeLocale(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(LOCALE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LOCALE_EVENT, callback);
  };
}

export function AccessPortal() {
  const locale = useSyncExternalStore<PortalLocale>(subscribeLocale, readStoredLocale, () => "en");
  const t = PORTAL_TRANSLATIONS[locale];

  const [state, setState] = useState<"opening" | "verify" | "ready" | "refused">("opening");
  const [message, setMessage] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const token = useRef<string | null>(null);
  const [resources, setResources] = useState<Resources | null>(null);
  const [section, setSection] = useState<{ key: string; data: Record<string, unknown> } | null>(
    null,
  );
  const [playing, setPlaying] = useState<SignedAccess | null>(null);
  const [zkDoc, setZkDoc] = useState<{ id: string; name: string } | null>(null);
  const exchanged = useRef(false);

  const chooseLocale = (next: PortalLocale) => {
    try {
      window.localStorage.setItem(PORTAL_LOCALE_STORAGE_KEY, next);
      window.dispatchEvent(new Event(LOCALE_EVENT));
    } catch {
      // Ignore storage access errors.
    }
  };

  const load = useCallback(async () => {
    const { data } = await apiClient.get<Resources>("/access/resources");
    setResources(data);
    setState("ready");
  }, []);

  useEffect(() => {
    if (exchanged.current) return;
    exchanged.current = true;

    void (async () => {
      token.current = takeLinkSecret();
      try {
        if (token.current) {
          const { data } = await apiClient.post<Summary | Challenge>("/access/exchange", {
            token: token.current,
          });
          if ("verificationRequired" in data) {
            setChallenge(data);
            setState("verify");
            return;
          }
          token.current = null;
        }
        await load();
      } catch (error) {
        setState("refused");
        setMessage(
          error instanceof ApiError
            ? error.message
            : "This link could not be opened. Ask the person who sent it for a new one.",
        );
      }
    })();
  }, [load]);

  const submitCode = async () => {
    if (!token.current) return;
    setVerifying(true);
    setMessage(null);
    try {
      await apiClient.post<Summary>("/access/exchange", { token: token.current, code });
      token.current = null;
      setCode("");
      await load();
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "That code could not be checked.");
      if (error instanceof ApiError && error.status === 401) setState("refused");
    } finally {
      setVerifying(false);
    }
  };

  const sendNewCode = async () => {
    if (!token.current) return;
    setVerifying(true);
    setMessage(null);
    try {
      const { data } = await apiClient.post<Summary | Challenge>("/access/exchange", {
        token: token.current,
      });
      if ("verificationRequired" in data) setChallenge(data);
      setCode("");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "A new code could not be sent.");
    } finally {
      setVerifying(false);
    }
  };

  const openDocument = async (doc: { id: string; name: string }) => {
    if (isZeroKnowledgeFileName(doc.name)) {
      setZkDoc(doc);
      return;
    }
    try {
      const { data } = await apiClient.get<SignedAccess>(`/access/documents/${doc.id}/download`);
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "That file could not be opened.");
    }
  };

  const playVideo = async (id: string) => {
    try {
      const { data } = await apiClient.get<SignedAccess>(`/access/videos/${id}`);
      setPlaying(data);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "That message could not be played.");
    }
  };

  const openSection = async (key: string) => {
    try {
      const { data } = await apiClient.get<{ key: string; data: Record<string, unknown> }>(
        `/access/plan-sections/${key}`,
      );
      setSection({ key: data.key, data: data.data });
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "That section could not be opened.");
    }
  };

  const signOut = async () => {
    await apiClient.post("/access/logout", {});
    setResources(null);
    setState("refused");
    setMessage(t.signedOutMessage);
  };

  const languageBar = (
    <div className="flex flex-wrap items-center justify-end gap-1.5" aria-label={t.languageLabel}>
      <Languages className="size-3.5 text-muted-foreground" aria-hidden />
      {(["en", "hi", "hinglish"] as const).map((codeKey) => (
        <Button
          key={codeKey}
          type="button"
          size="sm"
          variant={locale === codeKey ? "secondary" : "ghost"}
          aria-pressed={locale === codeKey}
          onClick={() => chooseLocale(codeKey)}
          className={
            locale === codeKey
              ? "border-foreground/20 font-medium text-foreground"
              : "text-muted-foreground"
          }
        >
          {PORTAL_LOCALE_LABELS[codeKey]}
        </Button>
      ))}
    </div>
  );

  if (state === "opening") {
    return (
      <div className="space-y-4">
        {languageBar}
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (state === "verify" && challenge) {
    return (
      <div className="space-y-4">
        {languageBar}
        <Card className="glass">
          <CardHeader>
            <h1 className="flex items-center gap-2 font-heading text-xl font-semibold">
              <MailCheck className="size-5 text-primary" aria-hidden />
              {t.verifyTitle}
            </h1>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p className="text-muted-foreground">
              {t.verifyBody(challenge.sentTo, formatDateTime(challenge.codeExpiresAt))}
            </p>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void submitCode();
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="release-code">{t.verifyCodeLabel}</Label>
                <Input
                  id="release-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                  aria-describedby={message ? "release-code-error" : undefined}
                  aria-invalid={message ? true : undefined}
                  className="max-w-40 text-lg tracking-[0.3em]"
                />
                {message && (
                  <p id="release-code-error" role="alert" className="text-xs text-destructive">
                    {message}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={verifying || code.length !== 6}>
                  {t.verifySubmit}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={verifying}
                  onClick={() => void sendNewCode()}
                >
                  {t.verifyResend}
                </Button>
              </div>
            </form>
            <p className="text-xs text-muted-foreground">{t.verifyHint}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (state === "refused" || !resources) {
    return (
      <div className="space-y-4">
        {languageBar}
        <Card>
          <CardHeader>
            <h1 className="font-heading text-xl font-medium">{t.refusedTitle}</h1>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <div className="space-y-1.5">
              <p>{message ?? t.refusedFallback}</p>
              <p>{t.refusedHint}</p>
            </div>
            <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              Back to home page
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { grant } = resources;

  return (
    <div className="space-y-6 break-words">
      {languageBar}
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">{t.hello(grant.beneficiaryName)}</p>
        <h1 className="text-2xl font-semibold sm:text-3xl">
          {grant.ownerName} {t.grantLabel[grant.grantType]}.
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-success" aria-hidden />
          {t.readOnlyUntil(formatDateTime(grant.expiresAt))}
        </p>
      </header>

      {grant.grantType === "DMS_RELEASE" && (
        <Card className="glass" aria-labelledby="release-context">
          <CardHeader>
            <CardTitle id="release-context" className="text-base">
              {t.whyTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">{t.whyBody(grant.ownerName)}</p>
            <dl className="grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-muted-foreground">{t.authorizedBy}</dt>
                <dd className="font-medium">{t.authorizedValue(grant.ownerName)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t.releasedLabel}</dt>
                <dd className="font-medium">{formatDateTime(grant.issuedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t.accessUntilLabel}</dt>
                <dd className="font-medium">{formatDateTime(grant.expiresAt)}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              {t.whyFooter(grant.ownerName, Boolean(grant.verifiedAt))}
            </p>
          </CardContent>
        </Card>
      )}

      {message && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {message}
        </p>
      )}

      {resources.documents.length > 0 && (
        <Section icon={FileText} title={t.documentsTitle}>
          {resources.documents.map((document) => {
            const zk = isZeroKnowledgeFileName(document.name);
            return (
              <Row
                key={document.id}
                title={document.name}
                subtitle={`${document.mimeType} · ${formatBytes(document.sizeBytes)}`}
                action={
                  <Button variant="outline" size="sm" onClick={() => void openDocument(document)}>
                    {zk ? <Lock data-icon="inline-start" /> : <Download data-icon="inline-start" />}
                    {zk ? t.decryptBtn : t.openBtn}
                  </Button>
                }
              />
            );
          })}
        </Section>
      )}

      {resources.videos.length > 0 && (
        <Section icon={Video} title={t.videosTitle}>
          {resources.videos.map((video) => (
            <Row
              key={video.id}
              title={video.title}
              subtitle={video.description ?? t.videoFallbackSubtitle}
              action={
                <Button variant="outline" size="sm" onClick={() => void playVideo(video.id)}>
                  <Play data-icon="inline-start" />
                  {t.playBtn}
                </Button>
              }
            />
          ))}
        </Section>
      )}

      {playing && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">{playing.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <video
              src={playing.url}
              controls
              playsInline
              className="aspect-video w-full rounded-lg bg-black/90"
            />
          </CardContent>
        </Card>
      )}

      {resources.assets.length > 0 && (
        <Section icon={Gem} title={t.assetsTitle}>
          {resources.assets.map((asset) => (
            <Row
              key={asset.id}
              title={asset.name}
              subtitle={asset.category.replace(/_/g, " ").toLowerCase()}
            />
          ))}
          <p className="px-1 pt-1 text-xs text-muted-foreground">{t.assetsNote}</p>
        </Section>
      )}

      {resources.planSections.length > 0 && (
        <Section icon={ScrollText} title={t.planSectionsTitle}>
          {resources.planSections.map((entry) => (
            <Row
              key={entry.key}
              title={PLAN_SECTION_TITLES[entry.key as PlanSectionKey] ?? entry.key}
              subtitle={entry.available ? t.planAvailable : t.planIncomplete}
              action={
                entry.available ? (
                  <Button variant="outline" size="sm" onClick={() => void openSection(entry.key)}>
                    {t.readBtn}
                  </Button>
                ) : undefined
              }
            />
          ))}
        </Section>
      )}

      {section && (
        <Card className="glass">
          <CardHeader>
            <CardTitle className="text-base">
              {PLAN_SECTION_TITLES[section.key as PlanSectionKey] ?? section.key}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2 text-sm">
              {Object.entries(section.data).map(([key, value]) => (
                <div key={key} className="grid gap-1 sm:grid-cols-[12rem_1fr]">
                  <dt className="text-muted-foreground">{humanize(key)}</dt>
                  <dd className="break-words">{render(value)}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-end pt-2">
        <Button variant="ghost" size="sm" onClick={() => void signOut()}>
          {t.signOutBtn}
        </Button>
      </div>

      {zkDoc && (
        <ZkDecryptDialog
          open
          onOpenChange={(open) => !open && setZkDoc(null)}
          documentName={zkDoc.name}
          fetchEncryptedText={async () => {
            const { data } = await apiClient.get<SignedAccess>(
              `/access/documents/${zkDoc.id}/download`,
            );
            const response = await fetch(data.url);
            if (!response.ok) throw new Error("Could not download encrypted file.");
            return response.text();
          }}
        />
      )}
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof FileText;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="glass">
      <CardHeader className="flex flex-row items-center gap-2 space-y-0">
        <Icon className="size-4 text-brand-cyan" aria-hidden />
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  );
}

function Row({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function humanize(key: string): string {
  return key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_]/g, " ")
    .replace(/^./, (character) => character.toUpperCase());
}

function render(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map(render).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

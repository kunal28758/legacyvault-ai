import { isZeroKnowledgeFileName } from "@/lib/client/zk-crypto";
import type { AssetWithAssignments } from "@/lib/types/asset";
import type { DeadManSwitch } from "@/lib/types/dms";
import type { DocumentSummary } from "@/lib/types/document";

/**
 * Weighted, real-state security controls shared by Dashboard and Security Centre.
 * Missing controls score 0 (never half credit), so the score always reflects
 * the owner's actual protection posture out of 100.
 */
export interface SecurityCheck {
  id: string;
  title: string;
  status: "good" | "attention" | "risk";
  /** Share of the 100-point score. Weights always sum to 100. */
  weight: number;
  /** Points earned for this control (0..weight). */
  earned: number;
  detail: string;
  href?: string;
  action?: string;
}

export interface SecurityInputs {
  mfaEnabled: boolean;
  emailVerified: boolean;
  emailAddress?: string | null;
  /** Clerk verification strategy (e.g. "from_oauth_google", "email_code"). */
  emailVerificationMethod?: string | null;
  alternateEmail: string | null;
  beneficiaryCount: number;
  /** Accepted (ACTIVE) beneficiaries only. */
  activeBeneficiaryCount: number;
  /** Invited (PENDING) beneficiaries awaiting acceptance. */
  pendingBeneficiaryCount?: number;
  planFinalized: boolean;
  planHasDraft?: boolean;
  deadManSwitch: DeadManSwitch | null;
  emergencyContactCount: number;
  encryptedFieldCount: number;
}

export interface SecurityBand {
  label: "Strong" | "Fair" | "Needs work" | "At risk";
  tone: "success" | "warning" | "danger";
  summary: string;
}

/** Counts actual encrypted values stored (never inflates plain physical assets). */
export function countEncryptedFields(input: {
  hasIdentificationDetails: boolean;
  assets: AssetWithAssignments[];
  documents: DocumentSummary[];
}): number {
  let count = input.hasIdentificationDetails ? 1 : 0;
  for (const { asset } of input.assets) {
    if (asset.kind === "FINANCIAL_ASSET") {
      if (asset.hasAccountNumber) count += 1;
      if (asset.hasPolicyNumber) count += 1;
    } else if (asset.kind === "DIGITAL_ASSET") {
      if (asset.hasCredentials) count += 1;
      if (asset.hasRecoveryInfo) count += 1;
    }
  }
  for (const doc of input.documents) {
    if (isZeroKnowledgeFileName(doc.name)) count += 1;
  }
  return count;
}

export function securityChecks(input: SecurityInputs): SecurityCheck[] {
  const dmsStatus = input.deadManSwitch?.status ?? "INACTIVE";
  const dmsContacts = input.deadManSwitch?.contacts.length ?? 0;
  const dmsMonitoring = ["ACTIVE", "REMINDER_SENT", "GRACE_PERIOD"].includes(dmsStatus);
  const dmsPending = ["ESCALATING", "RELEASING", "RELEASED"].includes(dmsStatus);
  const pendingBeneficiaries = input.pendingBeneficiaryCount ?? 0;

  const dmsEarned =
    dmsMonitoring && dmsContacts > 0
      ? 20
      : dmsMonitoring
        ? 12
        : dmsStatus === "PAUSED"
          ? 8
          : dmsPending
            ? 4
            : 0;
  const dmsState: SecurityCheck["status"] =
    dmsMonitoring && dmsContacts > 0
      ? "good"
      : dmsMonitoring || dmsStatus === "PAUSED"
        ? "attention"
        : "risk";

  const benEarned = input.activeBeneficiaryCount > 0 ? 8 : pendingBeneficiaries > 0 ? 4 : 0;
  const planEarned = input.planFinalized ? 7 : input.planHasDraft ? 3 : 0;

  return [
    {
      id: "mfa",
      title: "Two-factor auth (2FA)",
      status: input.mfaEnabled ? "good" : "risk",
      weight: 30,
      earned: input.mfaEnabled ? 30 : 0,
      detail: input.mfaEnabled
        ? "Protects sign-in and sensitive actions."
        : dmsStatus !== "INACTIVE"
          ? "Turn on 2FA to keep full Dead Man’s Switch control."
          : "Turn on 2FA to protect your vault and unlock the switch.",
      href: "/settings?tab=security",
      action: input.mfaEnabled ? undefined : "Turn on 2FA",
    },
    {
      id: "dms",
      title: "Dead Man’s Switch",
      status: dmsState,
      weight: 20,
      earned: dmsEarned,
      detail:
        dmsStatus === "RELEASED"
          ? "Released — review access or revoke links."
          : input.deadManSwitch?.releaseHold
            ? "Release paused — warning email not confirmed."
            : dmsPending
              ? "Release pending — check in now to stop it."
              : dmsMonitoring && dmsContacts > 0
                ? `Active · ${dmsContacts} trusted contact${dmsContacts === 1 ? "" : "s"}.`
                : dmsMonitoring
                  ? "Active, but add a trusted contact."
                  : dmsStatus === "PAUSED"
                    ? "Paused — no check-in timer running."
                    : "Not set up yet.",
      href: "/dead-man-switch",
      action:
        dmsStatus === "RELEASED"
          ? "Review release"
          : dmsPending
            ? "Check in"
            : dmsMonitoring && dmsContacts > 0
              ? undefined
              : dmsMonitoring
                ? "Add contact"
                : "Set up switch",
    },
    {
      id: "email",
      title: "Verified email",
      status: input.emailVerified ? "good" : "attention",
      weight: 10,
      earned: input.emailVerified ? 10 : 0,
      detail: input.emailVerified
        ? (() => {
            const addr = input.emailAddress ? ` (${input.emailAddress})` : "";
            const method = input.emailVerificationMethod ?? "";
            if (method === "from_oauth_google") {
              return `Verified by Google${addr} — contributes 10 of 100 pts.`;
            }
            if (method === "email_code" || method === "email_link") {
              return `Verified by email${addr} — contributes 10 of 100 pts.`;
            }
            return `Verified at sign-in${addr} — contributes 10 of 100 pts.`;
          })()
        : "Not verified yet — confirm your primary email.",
      href: "/settings",
      action: input.emailVerified ? undefined : "Verify email",
    },
    {
      id: "recovery",
      title: "Recovery email",
      status: input.alternateEmail ? "good" : "attention",
      weight: 10,
      earned: input.alternateEmail ? 10 : 0,
      detail: input.alternateEmail ? "Backup address on file." : "Add a backup recovery email.",
      href: "/settings",
      action: input.alternateEmail ? undefined : "Add email",
    },
    {
      id: "emergency",
      title: "Emergency access",
      status: input.emergencyContactCount > 0 ? "good" : "attention",
      weight: 10,
      earned: input.emergencyContactCount > 0 ? 10 : 0,
      detail:
        input.emergencyContactCount > 0
          ? `${input.emergencyContactCount} contact${input.emergencyContactCount === 1 ? "" : "s"} can request access.`
          : "No emergency contact set.",
      href: "/emergency-access",
      action: input.emergencyContactCount > 0 ? undefined : "Add contact",
    },
    {
      id: "beneficiaries",
      title: "Beneficiaries",
      status: input.activeBeneficiaryCount > 0 ? "good" : "attention",
      weight: 8,
      earned: benEarned,
      detail:
        input.activeBeneficiaryCount > 0
          ? `${input.activeBeneficiaryCount} of ${input.beneficiaryCount} active.`
          : pendingBeneficiaries > 0
            ? `${pendingBeneficiaries} invited — awaiting acceptance.`
            : "No beneficiaries added yet.",
      href: "/beneficiaries",
      action: input.activeBeneficiaryCount > 0 ? undefined : "Add beneficiary",
    },
    {
      id: "plan",
      title: "Legacy plan",
      status: input.planFinalized ? "good" : "attention",
      weight: 7,
      earned: planEarned,
      detail: input.planFinalized
        ? "Finalized snapshot saved."
        : input.planHasDraft
          ? "Draft in progress — finalize to lock."
          : "No legacy plan started.",
      href: "/legacy-plan",
      action: input.planFinalized ? undefined : input.planHasDraft ? "Finalize plan" : "Start plan",
    },
    {
      id: "encryption",
      title: "Encrypted vault records",
      status: input.encryptedFieldCount > 0 ? "good" : "attention",
      weight: 5,
      earned: input.encryptedFieldCount > 0 ? 5 : 0,
      detail:
        input.encryptedFieldCount > 0
          ? `${input.encryptedFieldCount} value${input.encryptedFieldCount === 1 ? "" : "s"} AES-256-GCM encrypted.`
          : "No encrypted fields stored yet.",
      href: "/assets",
      action: input.encryptedFieldCount > 0 ? undefined : "Add record",
    },
  ];
}

/** Exact earned points out of total weight (0–100). */
export function securityScore(checks: SecurityCheck[]): number {
  const totalWeight = checks.reduce((sum, check) => sum + check.weight, 0);
  if (totalWeight <= 0) return 0;
  const earned = checks.reduce((sum, check) => sum + check.earned, 0);
  return Math.round((earned / totalWeight) * 100);
}

/** Consistent severity band + one-line verdict across Dashboard and Security Centre. */
export function securityBand(score: number, checks: SecurityCheck[]): SecurityBand {
  const mfaOff = checks.some((c) => c.id === "mfa" && c.earned === 0);
  const dmsUrgent = checks.some((c) => c.id === "dms" && c.status === "risk" && c.earned > 0);
  if (dmsUrgent) {
    return { label: "At risk", tone: "danger", summary: "Action needed — switch pending." };
  }
  if (score >= 80 && !mfaOff) {
    return { label: "Strong", tone: "success", summary: "Key protections active." };
  }
  if (score >= 55) {
    return {
      label: "Fair",
      tone: "warning",
      summary: mfaOff ? "Turn on 2FA to unlock Strong." : "Close remaining gaps below.",
    };
  }
  if (score >= 30) {
    return {
      label: "Needs work",
      tone: "warning",
      summary: mfaOff ? "2FA is off — top priority." : "Key safeguards missing.",
    };
  }
  return {
    label: "At risk",
    tone: "danger",
    summary: mfaOff ? "2FA & switch are off." : "Set up core protections.",
  };
}

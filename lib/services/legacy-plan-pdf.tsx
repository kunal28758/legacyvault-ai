import "server-only";

import React from "react";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

import { ApiError } from "@/lib/api/errors";
import { audit } from "@/lib/audit/audit.service";
import type { AppUser } from "@/lib/auth/ensure-app-user";
import { createUserClient } from "@/lib/db/server";
import * as assetRepository from "@/lib/repositories/asset.repository";
import * as beneficiaryRepository from "@/lib/repositories/beneficiary.repository";
import * as documentRepository from "@/lib/repositories/document.repository";
import * as planRepository from "@/lib/repositories/legacy-plan.repository";

/**
 * Formatted PDF export for Legacy Plans and AI Will Drafts (FR-M012, Constitution V).
 *
 * Renders purely server-side with `@react-pdf/renderer`, never includes encrypted
 * asset numbers or storage keys, and always stamps a prominent legal-tech
 * informational disclaimer.
 */
export interface PdfSectionBlock {
  heading: string;
  entries: { label: string; value: string }[];
  paragraphs?: string[];
  badge?: string;
}

export interface WillPdfInput {
  title: string;
  subtitle: string;
  statusLabel: string;
  generatedAt: string;
  disclaimer: string;
  sections: PdfSectionBlock[];
  includeWitnessBlock?: boolean;
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 44,
    paddingBottom: 52,
    paddingHorizontal: 44,
    fontFamily: "Helvetica",
    fontSize: 10,
    lineHeight: 1.45,
    color: "#111827",
    backgroundColor: "#ffffff",
  },
  header: {
    borderBottomWidth: 1.5,
    borderBottomColor: "#0f172a",
    paddingBottom: 12,
    marginBottom: 14,
  },
  eyebrow: {
    fontSize: 8,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: "#0369a1",
    fontFamily: "Helvetica-Bold",
    marginBottom: 4,
  },
  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    flex: 1,
  },
  statusBadge: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    backgroundColor: "#e2e8f0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    textTransform: "uppercase",
  },
  subtitle: {
    fontSize: 9,
    color: "#475569",
    marginTop: 4,
  },
  disclaimerBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderLeftWidth: 3,
    borderLeftColor: "#0284c7",
    padding: 10,
    marginBottom: 16,
    borderRadius: 3,
  },
  disclaimerTitle: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    color: "#0369a1",
    marginBottom: 3,
  },
  disclaimerText: {
    fontSize: 8.5,
    color: "#334155",
    lineHeight: 1.4,
  },
  section: {
    marginBottom: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingBottom: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  sectionHeading: {
    fontSize: 11.5,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  sectionBadge: {
    fontSize: 7.5,
    color: "#475569",
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
  },
  kvRow: {
    flexDirection: "row",
    marginBottom: 3,
    gap: 8,
  },
  kvLabel: {
    width: 135,
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: "#475569",
  },
  kvValue: {
    flex: 1,
    fontSize: 9.5,
    color: "#111827",
  },
  paragraph: {
    fontSize: 9.5,
    color: "#1e293b",
    marginBottom: 5,
    lineHeight: 1.5,
  },
  signatureSection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#94a3b8",
  },
  signatureGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 20,
    marginTop: 18,
  },
  signatureCol: {
    flex: 1,
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: "#334155",
    height: 22,
    marginBottom: 4,
  },
  signatureLabel: {
    fontSize: 8,
    color: "#475569",
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 44,
    right: 44,
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: "#64748b",
  },
});

export async function renderWillDocumentPdf(input: WillPdfInput): Promise<Buffer> {
  const doc = (
    <Document title={input.title} author="LegacyVault AI" creator="LegacyVault AI">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>LegacyVault AI · Digital Legacy Record</Text>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{input.title}</Text>
            <Text style={styles.statusBadge}>{input.statusLabel}</Text>
          </View>
          <Text style={styles.subtitle}>
            {input.subtitle} · Generated {input.generatedAt}
          </Text>
        </View>

        <View style={styles.disclaimerBox}>
          <Text style={styles.disclaimerTitle}>Legal-Tech Notice</Text>
          <Text style={styles.disclaimerText}>{input.disclaimer}</Text>
        </View>

        {input.sections.map((section, idx) => (
          <View key={`${section.heading}-${idx}`} style={styles.section} wrap={false}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionHeading}>{section.heading}</Text>
              {section.badge ? <Text style={styles.sectionBadge}>{section.badge}</Text> : null}
            </View>
            {section.entries.map((entry, eIdx) => (
              <View key={`${entry.label}-${eIdx}`} style={styles.kvRow}>
                <Text style={styles.kvLabel}>{entry.label}</Text>
                <Text style={styles.kvValue}>{entry.value}</Text>
              </View>
            ))}
            {section.paragraphs?.map((text, pIdx) => (
              <Text key={`p-${pIdx}`} style={styles.paragraph}>
                {text}
              </Text>
            ))}
          </View>
        ))}

        {input.includeWitnessBlock !== false ? (
          <View style={styles.signatureSection} wrap={false}>
            <Text style={styles.sectionHeading}>Execution &amp; Witness Attestation</Text>
            <Text style={[styles.disclaimerText, { marginTop: 4 }]}>
              Physical execution requirements (signatures, witness count, notarization, or
              registration) depend on your applicable jurisdiction. Review with qualified legal
              counsel before signing.
            </Text>
            <View style={styles.signatureGrid}>
              <View style={styles.signatureCol}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureLabel}>
                  Testator / Plan Owner Signature &amp; Date
                </Text>
              </View>
              <View style={styles.signatureCol}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureLabel}>Witness 1 Signature, Name &amp; Date</Text>
              </View>
              <View style={styles.signatureCol}>
                <View style={styles.signatureLine} />
                <Text style={styles.signatureLabel}>Witness 2 Signature, Name &amp; Date</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={styles.footer} fixed>
          <Text>LegacyVault AI — Informational Record Only</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}

function asObj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStr(value: unknown, fallback = "Not provided"): string {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

function formatDateLabel(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Date(ms).toISOString().slice(0, 10);
}

export async function exportLegacyPlanPdf(
  user: AppUser,
  planId: string,
  versionId: string | undefined,
  correlationId: string,
): Promise<{ bytes: Buffer; filename: string }> {
  const db = await createUserClient();
  const plan = await planRepository.findById(db, user.id, planId);
  if (!plan) throw ApiError.notFound();

  const version = versionId
    ? await planRepository.findVersion(db, user.id, planId, versionId)
    : null;
  if (versionId && !version) throw ApiError.notFound();

  const snapshot = version ? asObj(version.snapshotData) : null;
  const stepsData = snapshot ? asObj(snapshot.stepsData) : asObj(plan.stepsData);

  const hasSnapshotLists =
    snapshot !== null &&
    (Array.isArray(snapshot.financialAssets) ||
      Array.isArray(snapshot.physicalAssets) ||
      Array.isArray(snapshot.digitalAssets) ||
      Array.isArray(snapshot.documentAttachments));

  const [beneficiariesRes, financial, physical, digital, docsRes] = hasSnapshotLists
    ? [
        { rows: [], total: 0 },
        { rows: [], total: 0 },
        { rows: [], total: 0 },
        { rows: [], total: 0 },
        { rows: [], total: 0 },
      ]
    : await Promise.all([
        beneficiaryRepository.list(db, user.id, { page: 1, limit: 200 }),
        assetRepository.list(db, user.id, "FINANCIAL_ASSET", { page: 1, limit: 200 }),
        assetRepository.list(db, user.id, "PHYSICAL_ASSET", { page: 1, limit: 200 }),
        assetRepository.list(db, user.id, "DIGITAL_ASSET", { page: 1, limit: 200 }),
        documentRepository.list(db, user.id, { page: 1, limit: 200 }),
      ]);

  const personal = asObj(stepsData["personal-details"]);
  const family = asObj(stepsData["family-information"]);
  const wishes = asObj(stepsData["special-wishes"]);
  const benStep = asObj(stepsData["beneficiaries"]);
  const docStep = asObj(stepsData["document-attachments"]);

  const beneficiaryById = new Map(beneficiariesRes.rows.map((b) => [b.id, b]));
  const docById = new Map(docsRes.rows.map((d) => [d.id, d]));

  const snapshotBeneficiaries = Array.isArray(snapshot?.beneficiaries)
    ? (snapshot.beneficiaries as Record<string, unknown>[])
    : null;
  const selectedBenIds = Array.isArray(benStep.beneficiaryIds)
    ? (benStep.beneficiaryIds as string[])
    : [];

  const beneficiaryEntries: { label: string; value: string }[] = snapshotBeneficiaries
    ? snapshotBeneficiaries.map((b, i) => ({
        label: `Beneficiary ${i + 1}`,
        value: `${asStr(b.name, "Unnamed")} (${asStr(b.relationship, "Relationship not set")})`,
      }))
    : selectedBenIds.map((id, i) => {
        const b = beneficiaryById.get(id);
        return {
          label: `Beneficiary ${i + 1}`,
          value: b
            ? `${b.name} (${b.relationship || "Relationship not set"} · ${b.status})`
            : `Record ${id}`,
        };
      });

  const children = Array.isArray(family.children)
    ? (family.children as Record<string, unknown>[])
        .map(
          (c) =>
            `${asStr(c.name, "Unnamed")}${c.dateOfBirth ? ` (DOB: ${String(c.dateOfBirth)})` : ""}`,
        )
        .join("; ")
    : "";

  const snapshotAssets: { label: string; value: string }[] = hasSnapshotLists
    ? [
        ...(Array.isArray(snapshot?.financialAssets)
          ? (snapshot.financialAssets as Record<string, unknown>[]).map((a) => ({
              label: "FINANCIAL",
              value: `${asStr(a.name, "Unnamed")} (${asStr(a.category, "OTHER")}${a.estimatedValue != null ? ` · ${asStr(a.currency, "")} ${String(a.estimatedValue)}` : ""})`,
            }))
          : []),
        ...(Array.isArray(snapshot?.physicalAssets)
          ? (snapshot.physicalAssets as Record<string, unknown>[]).map((a) => ({
              label: "PHYSICAL",
              value: `${asStr(a.name, "Unnamed")} (${asStr(a.category, "OTHER")}${a.estimatedValue != null ? ` · ${asStr(a.currency, "")} ${String(a.estimatedValue)}` : ""})`,
            }))
          : []),
        ...(Array.isArray(snapshot?.digitalAssets)
          ? (snapshot.digitalAssets as Record<string, unknown>[]).map((a) => ({
              label: "DIGITAL",
              value: `${asStr(a.name, "Unnamed")} (${asStr(a.category, "OTHER")}${a.estimatedValue != null ? ` · ${asStr(a.currency, "")} ${String(a.estimatedValue)}` : ""})`,
            }))
          : []),
      ]
    : [];
  const allAssets = [...financial.rows, ...physical.rows, ...digital.rows];
  const liveAssetTotal = financial.total + physical.total + digital.total;
  const assetEntries = hasSnapshotLists
    ? snapshotAssets.length > 0
      ? snapshotAssets
      : [{ label: "Assets", value: "No vault assets recorded." }]
    : allAssets.length > 0
      ? [
          ...allAssets.map((a) => ({
            label: a.kind.replace("_ASSET", ""),
            value: `${a.name} (${a.category}${a.estimatedValue != null ? ` · ${a.currency ?? ""} ${a.estimatedValue}` : ""})`,
          })),
          ...(liveAssetTotal > allAssets.length
            ? [
                {
                  label: "Note",
                  value: `Showing first ${allAssets.length} of ${liveAssetTotal} assets.`,
                },
              ]
            : []),
        ]
      : [{ label: "Assets", value: "No vault assets recorded." }];

  const selectedDocIds = Array.isArray(docStep.documentIds)
    ? (docStep.documentIds as string[])
    : [];
  const snapshotDocs =
    hasSnapshotLists && Array.isArray(snapshot?.documentAttachments)
      ? (snapshot.documentAttachments as Record<string, unknown>[])
      : null;
  const uniqueSnapshotDocs = snapshotDocs
    ? [...new Map(snapshotDocs.map((d) => [String(d.documentId ?? d.name), d])).values()]
    : null;
  const docEntries = uniqueSnapshotDocs
    ? uniqueSnapshotDocs.length > 0
      ? uniqueSnapshotDocs.map((doc, idx) => ({
          label: `Attachment ${idx + 1}`,
          value: `${asStr(doc.name, "Document")} (${asStr(doc.mimeType, "application/octet-stream")})`,
        }))
      : [{ label: "Attachments", value: "No supporting vault documents attached." }]
    : selectedDocIds.length > 0
      ? [
          ...selectedDocIds.map((id, idx) => {
            const doc = docById.get(id);
            return {
              label: `Attachment ${idx + 1}`,
              value: doc ? `${doc.name} (${doc.mime_type})` : `Document ${id}`,
            };
          }),
          ...(docsRes.total > docsRes.rows.length
            ? [
                {
                  label: "Note",
                  value: `Loaded first ${docsRes.rows.length} of ${docsRes.total} vault documents for name lookup.`,
                },
              ]
            : []),
        ]
      : [{ label: "Attachments", value: "No supporting vault documents attached." }];

  const versionNumber = version?.versionNumber ?? plan.version;
  const isFinalized = Boolean(version) || plan.status === "FINALIZED";

  const bytes = await renderWillDocumentPdf({
    title: `Last Will & Legacy Plan · Version ${versionNumber}`,
    subtitle: isFinalized
      ? `Finalized ${formatDateLabel(version?.finalizedAt ?? plan.finalizedAt)}`
      : `Working Draft (Updated ${formatDateLabel(plan.updatedAt)})`,
    statusLabel: isFinalized ? "Finalized Snapshot" : "Draft — Not Finalized",
    generatedAt: new Date().toISOString().slice(0, 10),
    disclaimer:
      "This document is an informational summary exported from LegacyVault AI. It is not legal advice and does not by itself create a legally enforceable will. Consult a qualified attorney in your jurisdiction to review, witness, and execute any formal estate instrument.",
    sections: [
      {
        heading: "1. Personal Details",
        badge: personal.legalName ? "Provided" : "Incomplete",
        entries: [
          { label: "Full legal name", value: asStr(personal.legalName) },
          { label: "Date of birth", value: asStr(personal.dateOfBirth) },
          { label: "Nationality", value: asStr(personal.nationality) },
          {
            label: "Address",
            value:
              [personal.addressLine, personal.city, personal.country]
                .filter((v) => typeof v === "string" && v.trim().length > 0)
                .join(", ") || "Not provided",
          },
          { label: "ID reference type", value: asStr(personal.idType, "None specified") },
        ],
      },
      {
        heading: "2. Family Information",
        entries: [
          { label: "Marital status", value: asStr(family.maritalStatus) },
          { label: "Spouse / partner", value: asStr(family.spouseName, "Not specified") },
          { label: "Children", value: children || "None recorded" },
          { label: "Dependents & notes", value: asStr(family.dependents, "None recorded") },
        ],
      },
      {
        heading: "3. Designated Beneficiaries",
        entries:
          beneficiaryEntries.length > 0
            ? beneficiaryEntries
            : [{ label: "Beneficiaries", value: "No beneficiaries selected in plan." }],
      },
      {
        heading: "4. Recorded Vault Assets (Summary)",
        badge: "Encrypted fields omitted",
        entries: assetEntries,
      },
      {
        heading: "5. Special Wishes & Instructions",
        entries: [
          { label: "General instructions", value: asStr(wishes.instructions, "None recorded") },
          { label: "Funeral / memorial", value: asStr(wishes.funeralWishes, "None recorded") },
          { label: "Personal messages", value: asStr(wishes.messages, "None recorded") },
        ],
      },
      {
        heading: "6. Supporting Vault Documents",
        entries: docEntries,
      },
    ],
    includeWitnessBlock: true,
  });

  await audit.log({
    actorId: user.id,
    actorRole: user.role,
    action: "plan.exported_pdf",
    resourceType: "legacy_plan",
    resourceId: planId,
    outcome: "SUCCESS",
    correlationId,
    metadata: { versionNumber, versionId: version?.id ?? null, finalized: isFinalized },
  });

  return {
    bytes,
    filename: `legacyvault-will-v${versionNumber}-${isFinalized ? "final" : "draft"}.pdf`,
  };
}

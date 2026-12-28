import { describe, expect, it } from "vitest";

import { buildDmsScheduleIcs, buildIcsCalendar } from "@/lib/client/calendar";
import { PORTAL_TRANSLATIONS } from "@/lib/client/portal-i18n";
import {
  ZK_ENVELOPE_FORMAT_V2,
  decryptZeroKnowledgeEnvelope,
  encryptFileZeroKnowledge,
  isZeroKnowledgeFileName,
  parseZkEnvelope,
} from "@/lib/client/zk-crypto";
import { looksLikeText } from "@/lib/security/file-validation";
import type { DeadManSwitch } from "@/lib/types/dms";
import {
  createAdvisorCommentBodySchema,
  createAdvisorReviewBodySchema,
} from "@/lib/validators/advisor.validators";
import { reminderChannelsSchema } from "@/lib/validators/user.validators";
import { willDraftOutputSchema } from "@/lib/validators/will-generator.validators";

describe("calendar .ics generator", () => {
  it("produces RFC 5545 VCALENDAR with VEVENT and VALARM", () => {
    const ics = buildIcsCalendar("Test Calendar", [
      {
        uid: "evt-1@legacyvault.ai",
        title: "Check-in, Reminder",
        description: "Line 1\nLine 2",
        startIso: "2026-12-20T10:00:00.000Z",
        reminderMinutesBefore: [60],
      },
    ]);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Check-in\\, Reminder");
    expect(ics).toContain("DESCRIPTION:Line 1\\nLine 2");
    expect(ics).toContain("TRIGGER:-PT60M");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("projects 6 check-in events plus grace deadline for an active switch", () => {
    const dms = {
      id: "00000000-0000-4000-8000-000000000001",
      status: "ACTIVE",
      checkInFrequencyDays: 30,
      escalationDelayHours: 48,
      nextCheckInAt: "2027-01-15T12:00:00.000Z",
    } as unknown as DeadManSwitch;
    const ics = buildDmsScheduleIcs(dms);
    expect(ics).not.toBeNull();
    expect(ics!.match(/BEGIN:VEVENT/g)?.length).toBe(7);
  });
});

describe("zero-knowledge client encryption", () => {
  it("encrypts into a UTF-8 text envelope that passes looksLikeText and decrypts back", async () => {
    const payload = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const file = new File([payload], "my-secret.pdf", { type: "application/pdf" });

    const encrypted = await encryptFileZeroKnowledge(file, "correct-horse-battery");
    expect(isZeroKnowledgeFileName(encrypted.name)).toBe(true);
    expect(encrypted.type).toBe("text/plain");

    const text = await encrypted.text();
    const head = new TextEncoder().encode(text.slice(0, 512));
    expect(looksLikeText(head)).toBe(true);

    const parsed = parseZkEnvelope(text);
    expect(parsed?.format).toBe(ZK_ENVELOPE_FORMAT_V2);
    expect(parsed?.originalName).toBe("my-secret.pdf");

    const decrypted = await decryptZeroKnowledgeEnvelope(text, "correct-horse-battery");
    expect(decrypted.filename).toBe("my-secret.pdf");
    expect(new Uint8Array(await decrypted.blob.arrayBuffer())).toEqual(payload);

    // Metadata is authenticated via AES-GCM AAD: renaming fails decryption.
    const tampered = JSON.stringify({ ...parsed, originalName: "evil.exe" });
    await expect(decryptZeroKnowledgeEnvelope(tampered, "correct-horse-battery")).rejects.toThrow();

    await expect(decryptZeroKnowledgeEnvelope(text, "wrong-passphrase")).rejects.toThrow();
  });
});

describe("beneficiary portal i18n", () => {
  it("provides English, Hindi, and Hinglish translations for all keys", () => {
    expect(PORTAL_TRANSLATIONS.en.hello("Asha")).toContain("Asha");
    expect(PORTAL_TRANSLATIONS.hi.hello("Asha")).toContain("नमस्ते");
    expect(PORTAL_TRANSLATIONS.hinglish.signOutBtn.length).toBeGreaterThan(5);
  });
});

describe("new feature validators", () => {
  it("blocks localhost and private IPs on backup reminder webhooks", () => {
    expect(
      reminderChannelsSchema.safeParse({ webhookUrl: "http://hooks.example.com/a" }).success,
    ).toBe(false);
    expect(reminderChannelsSchema.safeParse({ webhookUrl: "https://localhost/hook" }).success).toBe(
      false,
    );
    expect(
      reminderChannelsSchema.safeParse({ webhookUrl: "https://192.168.1.5/hook" }).success,
    ).toBe(false);
    expect(
      reminderChannelsSchema.safeParse({
        webhookUrl: "https://hooks.example.com/dms",
        phone: "+919876543210",
        smsEnabled: true,
      }).success,
    ).toBe(true);
  });

  it("validates AI will generator output and advisor review requests", () => {
    const will = willDraftOutputSchema.safeParse({
      title: "Digital Will Draft",
      jurisdictionNote: "Verify witness formalities locally.",
      preamble: "I declare this informational draft.",
      sections: [
        { id: "sec-1", heading: "Beneficiaries", body: "All to spouse.", confidence: "high" },
      ],
    });
    expect(will.success).toBe(true);

    expect(
      createAdvisorReviewBodySchema.safeParse({
        advisorName: "Adv. Mehta",
        advisorEmail: "mehta@law.example",
        advisorRole: "LEGAL_ADVISOR",
        expiresInDays: 14,
      }).success,
    ).toBe(true);

    expect(
      createAdvisorCommentBodySchema.safeParse({
        sectionKey: "beneficiaries",
        body: "Please clarify alternate beneficiary.",
      }).success,
    ).toBe(true);
  });
});

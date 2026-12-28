import type { DeadManSwitch } from "@/lib/types/dms";

export interface CalendarEventInput {
  uid: string;
  title: string;
  description: string;
  startIso: string;
  durationMinutes?: number;
  reminderMinutesBefore?: number[];
}

function formatUtcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Generates an RFC 5545 `.ics` calendar string that works with Google Calendar,
 * Apple Calendar, and Outlook.
 */
export function buildIcsCalendar(calendarName: string, events: CalendarEventInput[]): string {
  const nowStamp = formatUtcStamp(new Date());
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LegacyVault AI//Schedule Sync//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const event of events) {
    const startMs = Date.parse(event.startIso);
    if (Number.isNaN(startMs)) continue;
    const start = new Date(startMs);
    const end = new Date(startMs + (event.durationMinutes ?? 30) * 60_000);

    const safeUid = event.uid.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (!safeUid) continue;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${safeUid}`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatUtcStamp(start)}`);
    lines.push(`DTEND:${formatUtcStamp(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);

    for (const mins of event.reminderMinutesBefore ?? [1440, 120]) {
      lines.push("BEGIN:VALARM");
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${escapeIcsText(event.title)}`);
      lines.push(`TRIGGER:-PT${Math.max(5, Math.round(mins))}M`);
      lines.push("END:VALARM");
    }

    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

/** Projects the next 6 Dead Man's Switch check-in deadlines plus grace deadline. */
export function buildDmsScheduleIcs(dms: DeadManSwitch, nowMs = Date.now()): string | null {
  const baseMs = dms.nextCheckInAt
    ? Date.parse(dms.nextCheckInAt)
    : nowMs + dms.checkInFrequencyDays * 86_400_000;
  if (Number.isNaN(baseMs)) return null;

  const events: CalendarEventInput[] = [];
  const stepMs = Math.max(1, dms.checkInFrequencyDays) * 86_400_000;

  for (let i = 0; i < 6; i += 1) {
    const checkInMs = baseMs + i * stepMs;
    events.push({
      uid: `legacyvault-dms-checkin-${dms.id}-${i}@legacyvault.ai`,
      title: "LegacyVault: Dead Man's Switch Check-In Due",
      description:
        "Sign in to LegacyVault AI and click 'Check in' on the Dead Man's Switch page to keep your vault in active monitoring.",
      startIso: new Date(checkInMs).toISOString(),
      durationMinutes: 30,
      reminderMinutesBefore: [1440, 120],
    });
  }

  const graceMs = baseMs + Math.max(1, dms.escalationDelayHours || 24) * 3_600_000;
  events.push({
    uid: `legacyvault-dms-grace-${dms.id}@legacyvault.ai`,
    title: "LegacyVault: Grace Period Ends (Check-In Critical)",
    description:
      "If no check-in has been recorded, escalation to trusted contacts begins after this deadline.",
    startIso: new Date(graceMs).toISOString(),
    durationMinutes: 30,
    reminderMinutesBefore: [1440, 180],
  });

  return buildIcsCalendar("LegacyVault Dead Man's Switch", events);
}

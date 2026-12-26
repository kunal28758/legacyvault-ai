import "server-only";

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { getEnvGroup } from "@/lib/config/env";
import { logger } from "@/lib/observability/logger";
import { isSafePublicHttpsUrl } from "@/lib/validators/user.validators";

function isPrivateIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const parts = address.split(".").map(Number);
    const a = parts[0] ?? 0;
    const b = parts[1] ?? 0;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    return (
      lower === "::" ||
      lower === "::1" ||
      lower.startsWith("fe80:") ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("::ffff:")
    );
  }
  return true;
}

async function resolvesToPublicIp(webhookUrl: string): Promise<boolean> {
  let host: string;
  try {
    host = new URL(webhookUrl).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return false;
  }
  if (isIP(host)) return !isPrivateIp(host);
  try {
    const records = await lookup(host, { all: true });
    return records.length > 0 && records.every((record) => !isPrivateIp(record.address));
  } catch {
    return false;
  }
}

export interface ReminderChannelsConfig {
  webhookUrl?: string | null;
  smsEnabled?: boolean;
  whatsappEnabled?: boolean;
  phone?: string | null;
}

export function smsProviderConfigured(): { sms: boolean; whatsapp: boolean } {
  try {
    const sms = getEnvGroup("sms");
    const hasAuth = Boolean(sms.TWILIO_ACCOUNT_SID && sms.TWILIO_AUTH_TOKEN);
    return {
      sms: hasAuth && Boolean(sms.TWILIO_FROM_NUMBER),
      whatsapp: hasAuth && Boolean(sms.TWILIO_WHATSAPP_FROM),
    };
  } catch {
    return { sms: false, whatsapp: false };
  }
}

export function readReminderChannels(preferences: unknown): ReminderChannelsConfig {
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return {};
  const raw = (preferences as Record<string, unknown>).reminderChannels;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  return {
    webhookUrl: typeof obj.webhookUrl === "string" && obj.webhookUrl ? obj.webhookUrl : null,
    smsEnabled: obj.smsEnabled === true,
    whatsappEnabled: obj.whatsappEnabled === true,
    phone: typeof obj.phone === "string" && obj.phone ? obj.phone : null,
  };
}

export async function sendReminderWebhook(
  webhookUrl: string,
  payload: { event: string; title: string; message: string; sentAt: string },
): Promise<boolean> {
  if (!isSafePublicHttpsUrl(webhookUrl)) return false;
  if (!(await resolvesToPublicIp(webhookUrl))) return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        "X-LegacyVault-Event": payload.event,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return response.ok;
  } catch (err) {
    logger.warn({ err }, "secondary reminder webhook failed");
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendTwilioMessage(input: {
  to: string;
  channel: "sms" | "whatsapp";
  body: string;
}): Promise<boolean> {
  const status = smsProviderConfigured();
  if (input.channel === "sms" && !status.sms) return false;
  if (input.channel === "whatsapp" && !status.whatsapp) return false;

  const env = getEnvGroup("sms");
  const sid = env.TWILIO_ACCOUNT_SID!;
  const token = env.TWILIO_AUTH_TOKEN!;
  const from =
    input.channel === "whatsapp"
      ? env.TWILIO_WHATSAPP_FROM!.startsWith("whatsapp:")
        ? env.TWILIO_WHATSAPP_FROM!
        : `whatsapp:${env.TWILIO_WHATSAPP_FROM!}`
      : env.TWILIO_FROM_NUMBER!;
  const to =
    input.channel === "whatsapp" && !input.to.startsWith("whatsapp:")
      ? `whatsapp:${input.to}`
      : input.to;

  const form = new URLSearchParams({ From: from, To: to, Body: input.body });
  const auth = Buffer.from(`${sid}:${token}`).toString("base64");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: controller.signal,
      },
    );
    return response.ok;
  } catch (err) {
    logger.warn({ err, channel: input.channel }, "twilio secondary reminder failed");
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Dispatches secondary backup reminders (Webhook, SMS, WhatsApp) for DMS &
 * emergency alerts without ever failing the primary email delivery.
 */
export async function dispatchSecondaryReminders(input: {
  type: string;
  title: string;
  content: string;
  preferences: unknown;
}): Promise<void> {
  if (!input.type.startsWith("dms.") && !input.type.startsWith("ea.")) return;

  const channels = readReminderChannels(input.preferences);
  const tasks: Promise<unknown>[] = [];

  if (channels.webhookUrl) {
    tasks.push(
      sendReminderWebhook(channels.webhookUrl, {
        event: input.type,
        title: input.title,
        message: input.content,
        sentAt: new Date().toISOString(),
      }),
    );
  }

  if (channels.phone) {
    const smsText = `LegacyVault AI: ${input.title} — ${input.content}`.slice(0, 480);
    if (channels.smsEnabled) {
      tasks.push(sendTwilioMessage({ to: channels.phone, channel: "sms", body: smsText }));
    }
    if (channels.whatsappEnabled) {
      tasks.push(sendTwilioMessage({ to: channels.phone, channel: "whatsapp", body: smsText }));
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

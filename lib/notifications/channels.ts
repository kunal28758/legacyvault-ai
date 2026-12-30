import "server-only";

import { lookup as dnsLookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";

import { getEnvGroup } from "@/lib/config/env";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { isPrivateOrSpecialIp, isSafePublicHttpsUrl } from "@/lib/validators/user.validators";

/**
 * Custom DNS lookup pinned to the validated address at connect time so a
 * short-TTL DNS record cannot rebind to a private/loopback IP between check
 * and socket creation (eliminates TOCTOU SSRF).
 */
function safePublicLookup(
  hostname: string,
  options: { all?: boolean; family?: number },
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | { address: string; family: number }[],
    family?: number,
  ) => void,
): void {
  const cleanHost = hostname.replace(/^\[|\]$/g, "");
  if (isIP(cleanHost)) {
    const family = isIP(cleanHost);
    if (isPrivateOrSpecialIp(cleanHost)) {
      callback(
        Object.assign(new Error("Webhook host resolves to a restricted address"), {
          code: "EACCES",
        }),
        "",
      );
      return;
    }
    if (options.all) callback(null, [{ address: cleanHost, family }]);
    else callback(null, cleanHost, family);
    return;
  }

  dnsLookup(cleanHost, { all: true, verbatim: true }, (err, records) => {
    if (err || !records || records.length === 0) {
      callback(
        err ?? Object.assign(new Error("DNS lookup returned no addresses"), { code: "ENOTFOUND" }),
        "",
      );
      return;
    }
    if (records.some((record) => isPrivateOrSpecialIp(record.address))) {
      callback(
        Object.assign(new Error("Webhook host resolves to a restricted address"), {
          code: "EACCES",
        }),
        "",
      );
      return;
    }
    if (options.all) {
      callback(
        null,
        records.map((r) => ({ address: r.address, family: r.family })),
      );
    } else {
      const first = records[0]!;
      callback(null, first.address, first.family);
    }
  });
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
  let parsed: URL;
  try {
    parsed = new URL(webhookUrl);
  } catch {
    return false;
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, "");
  const body = JSON.stringify(payload);
  return new Promise<boolean>((resolve) => {
    const req = httpsRequest(
      {
        protocol: "https:",
        hostname: host,
        port: parsed.port ? Number(parsed.port) : 443,
        path: `${parsed.pathname}${parsed.search}`,
        method: "POST",
        // TLS forbids setting ServerName to an IP literal (throws ERR_INVALID_ARG_VALUE).
        ...(isIP(host) ? {} : { servername: host }),
        rejectUnauthorized: true,
        timeout: 5_000,
        lookup: safePublicLookup as never,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": String(Buffer.byteLength(body)),
          "X-LegacyVault-Event": payload.event,
        },
      },
      (res) => {
        res.resume();
        const status = res.statusCode ?? 0;
        resolve(status >= 200 && status < 300);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("webhook request timed out"));
    });
    req.on("error", (err) => {
      logger.warn({ err }, "secondary reminder webhook failed");
      resolve(false);
    });
    req.write(body);
    req.end();
  });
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
  userId?: string;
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

  if (channels.phone && (channels.smsEnabled || channels.whatsappEnabled)) {
    const budget = input.userId
      ? await checkRateLimit({ policy: "sensitive", subject: `sms:${input.userId}` })
      : { allowed: true };
    if (budget.allowed) {
      const smsText = `LegacyVault AI: ${input.title} — ${input.content}`.slice(0, 480);
      if (channels.smsEnabled) {
        tasks.push(sendTwilioMessage({ to: channels.phone, channel: "sms", body: smsText }));
      }
      if (channels.whatsappEnabled) {
        tasks.push(sendTwilioMessage({ to: channels.phone, channel: "whatsapp", body: smsText }));
      }
    } else {
      logger.warn({ userId: input.userId }, "secondary SMS/WhatsApp reminder rate limited");
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

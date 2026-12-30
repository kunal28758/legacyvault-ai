// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";
import { EventEmitter } from "node:events";

const mockHttpsRequest = vi.hoisted(() => vi.fn());
vi.mock("node:https", () => ({
  request: mockHttpsRequest,
  default: { request: mockHttpsRequest },
}));

import { sourceExists, type DocumentCorpus } from "@/lib/ai/grounding";
import { splitIntoSpeechChunks } from "@/lib/client/speech";
import { decryptZeroKnowledgeEnvelope } from "@/lib/client/zk-crypto";
import { sendReminderWebhook } from "@/lib/notifications/channels";

describe("ponytail review fixes", () => {
  beforeEach(() => {
    mockHttpsRequest.mockReset();
  });

  it("omits TLS servername when sendReminderWebhook targets a public IP literal", async () => {
    mockHttpsRequest.mockImplementation((_opts, cb) => {
      const req = new EventEmitter() as EventEmitter & {
        write: () => void;
        end: () => void;
        destroy: () => void;
      };
      req.write = () => undefined;
      req.destroy = () => undefined;
      req.end = () => {
        const res = new EventEmitter() as EventEmitter & {
          statusCode: number;
          resume: () => void;
        };
        res.statusCode = 200;
        res.resume = () => undefined;
        cb(res);
      };
      return req;
    });

    const ok = await sendReminderWebhook("https://1.1.1.1/hook", {
      event: "dms.reminder",
      title: "Test",
      message: "Check in",
      sentAt: new Date().toISOString(),
    });
    expect(ok).toBe(true);
    const callOptions = mockHttpsRequest.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(callOptions.hostname).toBe("1.1.1.1");
    expect("servername" in callOptions).toBe(false);
  });

  it("sets TLS servername for domain webhook targets", async () => {
    mockHttpsRequest.mockImplementation((_opts, cb) => {
      const req = new EventEmitter() as EventEmitter & {
        write: () => void;
        end: () => void;
        destroy: () => void;
      };
      req.write = () => undefined;
      req.destroy = () => undefined;
      req.end = () => {
        const res = new EventEmitter() as EventEmitter & {
          statusCode: number;
          resume: () => void;
        };
        res.statusCode = 204;
        res.resume = () => undefined;
        cb(res);
      };
      return req;
    });

    const ok = await sendReminderWebhook("https://hooks.example.com/notify", {
      event: "dms.reminder",
      title: "Test",
      message: "Check in",
      sentAt: new Date().toISOString(),
    });
    expect(ok).toBe(true);
    const callOptions = mockHttpsRequest.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(callOptions.servername).toBe("hooks.example.com");
  });

  it("rejects fabricated multi-digit page citations in grounding sourceExists()", () => {
    const corpus: DocumentCorpus = {
      text: "hello world",
      labels: new Set(["page 1", "page 2"]),
    };
    expect(sourceExists("Page 1", corpus)).toBe(true);
    expect(sourceExists("Page 1, Page 2", corpus)).toBe(true);
    expect(sourceExists("Page 1 (top)", corpus)).toBe(true);
    expect(sourceExists("Page 10", corpus)).toBe(false);
    expect(sourceExists("Page 25", corpus)).toBe(false);
    expect(sourceExists("Page 1b", corpus)).toBe(false);
  });

  it("splits long punctuation-free sentences into speech chunks under maxLen", () => {
    const longSentence = "word ".repeat(110).trim();
    const chunks = splitIntoSpeechChunks(longSentence, 180);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(180);
    }
    expect(chunks.join(" ")).toBe(longSentence);
  });

  it("returns friendly error for corrupt base64 inside ZK envelope", async () => {
    const badEnvelope = JSON.stringify({
      format: "legacyvault-zk-v2",
      alg: "AES-256-GCM",
      kdf: "PBKDF2-SHA256",
      iterations: 310_000,
      salt: "!!!not-base64!!!",
      iv: "AAAAAAAAAAAAAAAA",
      originalName: "secret.pdf",
      originalMimeType: "application/pdf",
      ciphertext: "AAAA",
    });
    await expect(decryptZeroKnowledgeEnvelope(badEnvelope, "passphrase123")).rejects.toThrow(
      "This file is not a valid LegacyVault zero-knowledge envelope.",
    );
  });
});

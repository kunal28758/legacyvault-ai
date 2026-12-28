import "server-only";

import { createServiceClient } from "@/lib/db/server";

/**
 * Atomic single-use replay store for Copilot command confirmations (migration 0020).
 * Uses `createServiceClient()` because `copilot_consumed_confirmations` is a
 * Class C table with zero client policies.
 */
export async function consumeCopilotConfirmation(jti: string, expMs: number): Promise<boolean> {
  const db = createServiceClient();
  const { data, error } = await db.rpc("consume_copilot_confirmation", {
    p_jti: jti,
    p_expires_at: new Date(expMs).toISOString(),
  });
  if (error) throw error;
  return data === true;
}

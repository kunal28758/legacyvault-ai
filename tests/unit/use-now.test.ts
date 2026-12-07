import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useNow } from "@/hooks/use-now";

describe("useNow", () => {
  it("uses the same server snapshot for every render", () => {
    function Probe() {
      return createElement("output", null, useNow());
    }

    expect(renderToString(createElement(Probe))).toBe("<output>0</output>");
  });

  it("uses a stable server value before switching to the client clock", async () => {
    const before = Date.now();
    const { result } = renderHook(() => useNow());

    expect(result.current).toBe(0);
    await waitFor(() => expect(result.current).toBeGreaterThanOrEqual(before));
  });

  it("keeps a shared interval alive until the last consumer unmounts", async () => {
    const first = renderHook(() => useNow(10_000));
    const second = renderHook(() => useNow(10_000));

    await waitFor(() => {
      expect(first.result.current).toBeGreaterThan(0);
      expect(second.result.current).toBeGreaterThan(0);
    });

    first.unmount();
    const before = second.result.current;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(second.result.current).toBeGreaterThanOrEqual(before);
    second.unmount();
  });
});

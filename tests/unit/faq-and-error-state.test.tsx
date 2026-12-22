import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FaqList } from "@/app/(marketing)/_components/faq-list";
import { ErrorState } from "@/components/shared/error-state";

describe("FaqList", () => {
  const items = [
    { id: "faq-a", question: "Question A?", answer: "Answer A." },
    { id: "faq-b", question: "Question B?", answer: "Answer B." },
  ];

  it("expands and collapses all items and copies a direct anchor link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<FaqList items={items} />);
    expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getByRole("button", { name: "Collapse all" })).toBeInTheDocument();
    expect(screen.getByText("Answer B.").closest("details")).toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: /Copy link to: Question B/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/#faq-b")));

    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.getByRole("button", { name: "Expand all" })).toBeInTheDocument();
  });
});

describe("ErrorState", () => {
  it("renders a copy button for the reference ID and calls clipboard", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(<ErrorState correlationId="req-12345" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy reference ID" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("req-12345"));
  });
});

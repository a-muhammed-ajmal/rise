// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateField } from "./date-field";

function Form({ onEscape }: { onEscape?: () => void }) {
  const [date, setDate] = useState("2026-12-10");
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") onEscape?.();
      }}
    >
      <DateField value={date} onChange={setDate} placeholder="Pick a date" />
      <output>{date}</output>
    </div>
  );
}

describe("DateField", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the placeholder until a date is chosen", () => {
    render(<DateField value="" onChange={vi.fn()} placeholder="Pick a date" />);
    expect(screen.getByRole("button", { name: "Pick a date" })).toBeTruthy();
  });

  it("shows the date as DD/MM/YYYY and saves it as yyyy-MM-dd", () => {
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "10/12/2026" }));
    fireEvent.click(screen.getByText("15"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("2026-12-15")).toBeTruthy();
    expect(screen.getByRole("button", { name: "15/12/2026" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("closes only the picker on Escape, and gives focus back to the field", () => {
    const onEscape = vi.fn();
    render(<Form onEscape={onEscape} />);
    const field = screen.getByRole("button", { name: "10/12/2026" });
    field.focus();
    fireEvent.click(field);

    fireEvent.keyDown(screen.getByRole("button", { name: "Save" }), {
      key: "Escape",
    });

    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(onEscape).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });
});

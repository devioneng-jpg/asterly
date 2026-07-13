// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import MobileNav from "./MobileNav";


describe("MobileNav", () => {
  it("opens, exposes every destination, and closes after selection", async () => {
    const user = userEvent.setup();
    render(<MobileNav />);
    const trigger = screen.getByRole("button", { name: /toggle navigation/i });
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Product" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Features" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "About" })).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Features" }));
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

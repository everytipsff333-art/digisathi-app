import { describe, expect, it } from "vitest";
import {
  panelNavigation,
  panelSections,
  mobilePanelNavigation,
} from "./panel-routes";

describe("role navigation routes", () => {
  it("maps every sidebar link to a route allowed for that role", () => {
    for (const [role, items] of Object.entries(panelNavigation)) {
      for (const item of items) {
        const [root, section] = item.href.split("/").filter(Boolean);
        expect(root).toBe(role.toLowerCase());
        if (section) expect(panelSections[role as keyof typeof panelSections]).toContain(section);
      }
    }
  });

  it("maps each role's mobile navigation to the same role's valid routes", () => {
    for (const [role, items] of Object.entries(mobilePanelNavigation)) {
      for (const item of items) {
        const [root, section] = item.href.split("/").filter(Boolean);
        expect(root).toBe(role.toLowerCase());
        if (section) expect(panelSections[role as keyof typeof panelSections]).toContain(section);
      }
    }
  });
});

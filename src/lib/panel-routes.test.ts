import { describe, expect, it } from "vitest";
import {
  panelNavigation,
  panelSections,
  employeeBottomNavigation,
  partnerBottomNavigation,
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

  it("maps every Partner bottom-navigation link to a Partner route", () => {
    for (const item of partnerBottomNavigation) {
      const [root, section] = item.href.split("/").filter(Boolean);
      expect(root).toBe("partner");
      if (section) expect(panelSections.PARTNER).toContain(section);
    }
  });

  it("maps every Employee bottom-navigation link to an Employee route", () => {
    for (const item of employeeBottomNavigation) {
      const [root, section] = item.href.split("/").filter(Boolean);
      expect(root).toBe("employee");
      if (section) expect(panelSections.EMPLOYEE).toContain(section);
    }
  });
});

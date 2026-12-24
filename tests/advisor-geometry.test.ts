import { describe, expect, it } from "vitest";

import {
  clampDockWidth,
  clampFabPosition,
  clampFloatingRect,
  computeResizedRect,
  FAB_EDGE_MARGIN,
  FAB_SIZE,
  getAdvisorPrefsStorageKey,
  getDefaultFabPosition,
  getDefaultFloatingPrefs,
  MIN_CANVAS_WIDTH_PX,
  parseFloatingWindowPrefs,
  serializeFloatingWindowPrefs,
  shouldSnapToDock,
  SIDEBAR_RESERVED_PX,
  TOP_SAFE_MARGIN,
} from "../packages/registry/src/openapi/advisor";

describe("advisor-geometry 纯函数", () => {
  it("按 appKey 隔离 localStorage 键", () => {
    expect(getAdvisorPrefsStorageKey("studio")).toBe(
      "xlt:studio:advisor-window-prefs:v1",
    );
    expect(getAdvisorPrefsStorageKey("portal")).toBe(
      "xlt:portal:advisor-window-prefs:v1",
    );
    expect(getAdvisorPrefsStorageKey("studio")).not.toBe(
      getAdvisorPrefsStorageKey("lingfang"),
    );
  });

  it("1024-1280px 窄桌面屏钳制停靠宽度以保障主画布 >= 520px", () => {
    const dock1180 = clampDockWidth(520, 1180);
    expect(dock1180).toBe(412);
    expect(1180 - SIDEBAR_RESERVED_PX - dock1180).toBeGreaterThanOrEqual(
      MIN_CANVAS_WIDTH_PX,
    );

    expect(clampDockWidth(560, 1280)).toBe(512);
    expect(clampDockWidth(700, 1600)).toBe(560);
  });

  it("右边缘 24px 磁吸判定与窄屏禁用停靠", () => {
    expect(
      shouldSnapToDock({ x: 996, y: 100, width: 420, height: 600 }, 1440),
    ).toBe(true);
    expect(
      shouldSnapToDock({ x: 980, y: 100, width: 420, height: 600 }, 1440),
    ).toBe(false);
    expect(
      shouldSnapToDock({ x: 600, y: 100, width: 400, height: 600 }, 1000),
    ).toBe(false);
  });

  it("支持 6 向缩放、视口钳制与持久化安全回退", () => {
    const viewport = { width: 1440, height: 900 };
    const start = { x: 800, y: 150, width: 420, height: 600 };

    const resizedNW = computeResizedRect(start, "nw", -40, -50, viewport);
    expect(resizedNW.width).toBe(460);
    expect(resizedNW.height).toBe(650);
    expect(resizedNW.x).toBe(760);
    expect(resizedNW.y).toBe(100);

    const clamped = clampFloatingRect(
      { x: 2000, y: -50, width: 900, height: 1200 },
      viewport,
    );
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(viewport.width);
    expect(clamped.y).toBeGreaterThanOrEqual(8);

    const fallback = getDefaultFloatingPrefs(viewport);
    expect(fallback.mode).toBe("minimized");
    expect(parseFloatingWindowPrefs("not-json", viewport)).toEqual(fallback);

    const serialized = serializeFloatingWindowPrefs({
      ...fallback,
      mode: "docked",
      dockWidth: 460,
    });
    expect(parseFloatingWindowPrefs(serialized, viewport).mode).toBe("docked");
  });

  it("支持悬浮球默认定位、视口钳制与旧版持久化偏好向后兼容", () => {
    const viewport = { width: 1440, height: 900 };
    const def = getDefaultFabPosition(viewport);
    expect(def).toEqual({
      x: viewport.width - FAB_SIZE - FAB_EDGE_MARGIN,
      y: viewport.height - FAB_SIZE - FAB_EDGE_MARGIN,
    });

    const clampedOut = clampFabPosition({ x: -100, y: 2000 }, viewport);
    expect(clampedOut).toEqual({
      x: TOP_SAFE_MARGIN,
      y: viewport.height - FAB_SIZE - TOP_SAFE_MARGIN,
    });

    const legacyRaw = JSON.stringify({
      mode: "minimized",
      x: 800,
      y: 200,
      width: 420,
      height: 640,
      dockWidth: 420,
    });
    const parsedLegacy = parseFloatingWindowPrefs(legacyRaw, viewport);
    expect(parsedLegacy.fabX).toBe(def.x);
    expect(parsedLegacy.fabY).toBe(def.y);

    const customRaw = serializeFloatingWindowPrefs({
      ...getDefaultFloatingPrefs(viewport),
      fabX: 1300,
      fabY: 820,
    });
    const parsedNarrow = parseFloatingWindowPrefs(customRaw, {
      width: 800,
      height: 600,
    });
    expect(parsedNarrow.fabX).toBe(800 - FAB_SIZE - TOP_SAFE_MARGIN);
    expect(parsedNarrow.fabY).toBe(600 - FAB_SIZE - TOP_SAFE_MARGIN);
  });
});

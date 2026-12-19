import { describe, expect, it } from "vitest";

import {
  ThinkingLevel,
  ThinkingWireProtocol,
  clampThinkingLevel,
  getThinkingControlMode,
  resolveThinkingSelectionForModel,
} from "../thinking";

describe("xlt-agent-ui thinking helpers", () => {
  it("clamps requested thinking level deterministically with lower tie-breaker", () => {
    expect(
      clampThinkingLevel(ThinkingLevel.HIGH, [
        ThinkingLevel.MEDIUM,
        ThinkingLevel.XHIGH,
      ]),
    ).toBe(ThinkingLevel.MEDIUM);
    expect(
      clampThinkingLevel(ThinkingLevel.MAX, [
        ThinkingLevel.LOW,
        ThinkingLevel.MEDIUM,
        ThinkingLevel.HIGH,
      ]),
    ).toBe(ThinkingLevel.HIGH);
  });

  it("derives all five UI control modes", () => {
    expect(getThinkingControlMode(false, null)).toBe("HIDDEN");
    expect(getThinkingControlMode(true, null)).toBe("TOGGLE");
    expect(
      getThinkingControlMode(true, { alwaysOn: true, supportedLevels: [] }),
    ).toBe("ALWAYS_ON_READONLY");
    expect(
      getThinkingControlMode(true, {
        alwaysOn: false,
        supportedLevels: [ThinkingLevel.LOW, ThinkingLevel.HIGH],
      }),
    ).toBe("LEVELS_OPTIONAL");
    expect(
      getThinkingControlMode(true, {
        alwaysOn: true,
        supportedLevels: [ThinkingLevel.MINIMAL, ThinkingLevel.MEDIUM],
      }),
    ).toBe("LEVELS_ALWAYS_ON");
  });

  it("resolves and clamps thinking selection when switching models", () => {
    expect(
      resolveThinkingSelectionForModel(
        {
          thinkingMode: true,
          thinkingConfig: {
            alwaysOn: true,
            supportedLevels: [
              ThinkingLevel.MINIMAL,
              ThinkingLevel.LOW,
              ThinkingLevel.MEDIUM,
              ThinkingLevel.HIGH,
            ],
            defaultLevel: ThinkingLevel.MEDIUM,
            wireProtocol: ThinkingWireProtocol.OPENAI_REASONING_EFFORT,
          },
        },
        { thinking: false, thinkingLevel: ThinkingLevel.MAX },
      ),
    ).toEqual({
      thinking: true,
      thinkingLevel: ThinkingLevel.HIGH,
    });
  });
});

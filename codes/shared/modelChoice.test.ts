import { describe, expect, it } from "vitest";
import { builtInModelList, resolveModelChoice } from "./modelChoice";
import type { Effort, ModelInfo } from "./schemas";

const row = (value: string, efforts: Effort[] | null): ModelInfo => ({
  value,
  displayName: value,
  description: "",
  supportsEffort: efforts !== null,
  supportedEffortLevels: efforts ?? [],
});

const aliasDefault = row("default", ["low", "medium", "high", "xhigh"]);
const sonnet = row("claude-sonnet-5-5", ["low", "medium", "high"]);
const fable = row("claude-fable-5-2", ["low", "max"]);
const haiku = row("claude-haiku-5", null);

describe("resolving the Model", () => {
  it("is the saved Model when the list offers it", () => {
    expect(resolveModelChoice({ model: "claude-sonnet-5-5" }, [aliasDefault, sonnet]).model).toBe("claude-sonnet-5-5");
  });

  it("is the list's default row when the saved Model isn't offered", () => {
    expect(resolveModelChoice({ model: "claude-fable-5-1" }, [sonnet, aliasDefault]).model).toBe("default");
  });

  it("is the list's default row when no Model was chosen", () => {
    expect(resolveModelChoice({}, [sonnet, aliasDefault]).model).toBe("default");
  });

  it("is the first row when the list has no default row", () => {
    expect(resolveModelChoice({ model: "claude-fable-5-1" }, [fable, sonnet]).model).toBe("claude-fable-5-2");
    expect(resolveModelChoice({}, [fable, sonnet]).model).toBe("claude-fable-5-2");
  });
});

describe("resolving the Effort", () => {
  it("is the saved Effort when the Model supports it", () => {
    expect(resolveModelChoice({ model: "claude-sonnet-5-5", effort: "low" }, [sonnet]).effort).toBe("low");
  });

  it("is high when the Model doesn't support the saved Effort but offers high", () => {
    expect(resolveModelChoice({ model: "claude-sonnet-5-5", effort: "max" }, [sonnet]).effort).toBe("high");
  });

  it("is high when none was saved and the Model offers it", () => {
    expect(resolveModelChoice({ model: "claude-sonnet-5-5" }, [sonnet]).effort).toBe("high");
  });

  it("is none when the Model supports neither the saved Effort nor high", () => {
    expect(resolveModelChoice({ model: "claude-fable-5-2", effort: "medium" }, [fable]).effort).toBeUndefined();
    expect(resolveModelChoice({ model: "claude-fable-5-2" }, [fable]).effort).toBeUndefined();
  });

  it("is the saved Effort on a Model that offers it but not high", () => {
    expect(resolveModelChoice({ model: "claude-fable-5-2", effort: "max" }, [fable]).effort).toBe("max");
  });

  it("is always none for a Model without effort", () => {
    expect(resolveModelChoice({ model: "claude-haiku-5", effort: "high" }, [haiku]).effort).toBeUndefined();
    const listingHigh = { ...haiku, supportedEffortLevels: ["high"] satisfies Effort[] };
    expect(resolveModelChoice({ model: "claude-haiku-5", effort: "high" }, [listingHigh]).effort).toBeUndefined();
  });

  it("is checked against the Model the fallback gave, when the saved one isn't offered", () => {
    expect(resolveModelChoice({ model: "claude-sonnet-5-5", effort: "xhigh" }, [fable, aliasDefault])).toEqual({
      model: "default",
      effort: "xhigh",
    });
    expect(resolveModelChoice({ model: "claude-sonnet-5-5", effort: "xhigh" }, [haiku, fable])).toEqual({
      model: "claude-haiku-5",
      effort: undefined,
    });
  });
});

describe("the built-in Model list", () => {
  it("is Opus 5.5 alone, at high, never updated", () => {
    expect(builtInModelList.updatedAt).toBeNull();
    expect(builtInModelList.models).toEqual([
      expect.objectContaining({
        value: "claude-opus-5-5",
        displayName: "Opus 5.5",
        supportsEffort: true,
        supportedEffortLevels: ["high"],
      }),
    ]);
    expect(resolveModelChoice({}, builtInModelList.models)).toEqual({ model: "claude-opus-5-5", effort: "high" });
  });
});

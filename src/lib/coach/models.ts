export type CoachModel =
  | "claude-opus-5-5"
  | "claude-sonnet-5-5"
  | "claude-haiku-5-5";

export const DEFAULT_COACH_MODEL: CoachModel = "claude-opus-5-5";

export const COACH_MODELS: Record<CoachModel, { label: string }> = {
  "claude-opus-5-5": { label: "Claude Opus 5.5 (best)" },
  "claude-sonnet-5-5": { label: "Claude Sonnet 5.5" },
  "claude-haiku-5-5": { label: "Claude Haiku 5.5 (cheapest)" },
};

// `in` would also accept "toString" and every other name an object inherits.
const has = (record: object, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key);

export const isCoachModel = (value: unknown): value is CoachModel =>
  typeof value === "string" && has(COACH_MODELS, value);

// Models this app offered until December 2026. The saved "coach-model" setting
// and reviews saved in the browser can still name one, so they keep a label
// and a model to run in their place.
const RETIRED_MODELS: Record<string, { label: string; successor: CoachModel }> =
  {
    "claude-opus-5": { label: "Claude Opus 5", successor: "claude-opus-5-5" },
    "claude-sonnet-5": {
      label: "Claude Sonnet 5",
      successor: "claude-sonnet-5-5",
    },
    "claude-haiku-4-5": {
      label: "Claude Haiku 4.5",
      successor: "claude-haiku-5-5",
    },
  };

const retiredModel = (value: unknown) =>
  typeof value === "string" && has(RETIRED_MODELS, value)
    ? RETIRED_MODELS[value]
    : undefined;

/** The model to run for a saved id: itself, its successor, or the default. */
export const toCoachModel = (value: unknown): CoachModel =>
  isCoachModel(value)
    ? value
    : (retiredModel(value)?.successor ?? DEFAULT_COACH_MODEL);

/** A display name for whatever model id a saved review or report carries. */
export const coachModelLabel = (id: string): string =>
  isCoachModel(id) ? COACH_MODELS[id].label : (retiredModel(id)?.label ?? id);

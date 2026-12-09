import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { DEFAULT_COACH_MODEL, toCoachModel, type CoachModel } from "./models";
import type { CoachReview } from "./types";

// What the browser has saved. It can name a model this app no longer offers.
const savedCoachModelAtom = atomWithStorage<string>(
  "coach-model",
  DEFAULT_COACH_MODEL
);

/** The model to run: the saved one, or the model that replaced it. */
export const coachModelAtom = atom(
  (get): CoachModel => toCoachModel(get(savedCoachModelAtom)),
  (_get, set, model: CoachModel) => set(savedCoachModelAtom, model)
);

/** Review of the game currently open on the analysis page, if any. */
export const currentCoachReviewAtom = atom<CoachReview | undefined>(undefined);

// Chesskit keeps recent usernames as a JSON string of comma-separated names.
const USERNAME_KEYS = ["chesscom-username", "lichess-username"];

export const getKnownUsernames = (): string[] => {
  if (typeof window === "undefined") return [];
  return USERNAME_KEYS.flatMap((key) => {
    try {
      const raw = window.localStorage.getItem(key);
      const value: unknown = raw ? JSON.parse(raw) : "";
      return typeof value === "string"
        ? value.split(",").map((s) => s.trim())
        : [];
    } catch {
      return [];
    }
  }).filter(Boolean);
};

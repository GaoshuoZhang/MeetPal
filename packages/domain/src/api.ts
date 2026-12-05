import type { Cycle, TeamPlan } from "./types";

export type ResourceResponse<T> = { data: T };
export type PageResponse<T> = ResourceResponse<T[]> & {
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
};
export type PublicUser = { id: string; name: string };
export type CreatedResource = ResourceResponse<{ id: string }>;
export type MutationResponse = { result: unknown };
export type ErrorResponse = {
  error: { code: string; message: string; details?: unknown };
  /** @deprecated Use error.message. */
  message: string;
};
export type CreateTeamInput = TeamPlan;
export type TeamPatchInput = Partial<TeamPlan> & { version: number };
export type CreateActivityInput = {
  title: string;
  description: string;
  date: string;
  time: string;
  place: string;
  recognition: string;
  capacity: number;
  durationHours?: number;
  effort: string;
  cost: string;
  trip?: {
    destination: string;
    arrival: string;
    recognition: string;
    allowDestination: boolean;
  };
};
export const emptyCycle: Cycle = { kind: "daily", calendar: "solar", days: [] };

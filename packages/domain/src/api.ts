import type { Cycle, TeamPlan, Venue } from "./types";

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
  cover?: string;
  date: string;
  time: string;
  place: string;
  placeLocation?: Venue;
  recognition: string;
  recognitionAudio?: string;
  messageAudio?: string;
  contactByPhone?: boolean;
  capacity: number;
  durationHours?: number;
  effort: string;
  cost: string;
  costAudio?: string;
  accessibility?: string[];
  trip?: {
    destination: string;
    destinationLocation?: Venue;
    arrival: string;
    recognition: string;
  recognitionAudio?: string;
    allowDestination: boolean;
  };
};
export const emptyCycle: Cycle = { kind: "daily", calendar: "solar", days: [] };

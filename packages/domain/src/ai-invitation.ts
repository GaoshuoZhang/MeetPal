import type { Cycle, Venue } from "./types";

/** Unconfirmed information extracted from a resident's own words. */
export type InvitationIntent = {
  kind?: "activity" | "team";
  title?: string;
  description?: string;
  date?: string;
  time?: string;
  cycle?: Cycle;
  placeQuery?: string;
  capacity?: string;
  effort?: string;
  cost?: string;
  recognition?: string;
  contactByPhone?: boolean;
  duration?: string;
  trip?: boolean;
  destinationQuery?: string;
  arrival?: string;
  destinationRecognition?: string;
  allowDestination?: boolean;
  accessibility?: string[];
};

export type InvitationTurn = {
  intent: InvitationIntent;
  text: string;
  question: string;
  city?: string;
};

export type InvitationTurnResult = {
  patch: InvitationIntent;
  clear?: (keyof InvitationIntent)[];
};
export type InvitationPoint = "place" | "destination";
export type InvitationPlaceOptions = { point: InvitationPoint; query: string; values: Venue[] };
export type VoiceInvitation = {
  id: string;
  intent: InvitationIntent;
  place?: Venue;
  destination?: Venue;
  options?: InvitationPlaceOptions;
  lastReply: string;
  pendingReply: string;
  ambiguousTime?: string;
};
export type VoiceDraftResponse = { data: VoiceInvitation | null; updatedAt: string | null };

export type AiAvailability = {
  enabled: boolean;
  transcription: boolean;
  speech: boolean;
  transcriptionFormat?: "wav";
};

export type AiLineKind = "chat" | "transcription" | "speech";
export type AiLineConfig = {
  enabled: boolean;
  baseUrl: string;
  model: string;
  voice: string;
  keyConfigured: boolean;
};
export type AiAdminSettings = Record<AiLineKind, AiLineConfig & { version: string }>;
export type AiSettingsInput = Record<AiLineKind, Omit<AiLineConfig, "keyConfigured"> & { apiKey?: string }>;

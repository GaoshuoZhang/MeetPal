import type { Database, Draft, TeamPlan, Meeting, Vote, Venue } from "./types";
import type {
  CreateActivityInput,
  CreateTeamInput,
  CreatedResource,
  MutationResponse,
} from "@meetpal/domain";
import { request, ApiError } from "./api";
import { apiRepository } from "./store";
export {
  activityState,
  statusLabel,
  eligible,
  canEditTeam,
  eligibleAt,
  teamPlan,
  changeValue,
  fieldNames,
  voteReason,
  parseDuration,
  validTime,
  validateTime,
  validatePlan,
  records,
} from "@meetpal/domain";

async function mutate(
  path: string,
  body: unknown,
  method = "POST",
  idempotencyKey?: string,
  voiceDraftVersion?: string | null,
) {
  let response: MutationResponse | CreatedResource;
  try {
    response = await request<MutationResponse | CreatedResource>(path, body, {
      method,
      idempotencyKey,
      voiceDraftVersion,
    });
  } catch (error) {
    if (error instanceof ApiError && [401, 409].includes(error.status))
      await apiRepository.refresh().catch(() => {});
    throw error;
  }
  // The server has committed. A failed read must never invite repeating a write.
  apiRepository.markCommitted();
  await apiRepository.refresh().catch(() => {});
  return "data" in response ? response.data.id : response.result;
}
const team = (id: string) => `/teams/${encodeURIComponent(id)}`;
const activity = (id: string) => `/activities/${encodeURIComponent(id)}`;
export const joinTeam = (_db: Database, id: string, joined: boolean) =>
  mutate(`${team(id)}/membership`, { joined }, "PUT");
export const editTeam = (
  _db: Database,
  id: string,
  plan: TeamPlan,
  version: number,
) => mutate(team(id), { ...plan, version }, "PATCH");
export const vote = (_db: Database, id: string, choice: Vote) =>
  mutate(`/proposals/${encodeURIComponent(id)}/vote`, { choice }, "PUT");
export const register = (_db: Database, id: string, meeting: Meeting) =>
  mutate(`${activity(id)}/registration`, { meeting }, "PUT");
export const cancelRegistration = (_db: Database, id: string) =>
  mutate(`${activity(id)}/registration`, undefined, "DELETE");
export const cannotAttend = (_db: Database, id: string) =>
  mutate(
    `${activity(id)}/registration`,
    { attendance: "unavailable" },
    "PATCH",
  );
export const markAttendance = (
  _db: Database,
  id: string,
  user: string,
  present: boolean,
) =>
  mutate(
    `${activity(id)}/attendance/${encodeURIComponent(user)}`,
    { present },
    "PUT",
  );
export const finishActivity = (
  _db: Database,
  id: string,
  held: boolean,
  checked: boolean,
) => mutate(`${activity(id)}/completion`, { held, checked });
export const cancelActivity = (_db: Database, id: string, reason: string) =>
  mutate(`${activity(id)}/cancellation`, { reason });
export const reschedule = (
  _db: Database,
  id: string,
  date: string,
  time: string,
  place: string,
  reason: string,
  duration: string,
  arrival: string,
  placeLocation?: Venue,
) =>
  mutate(`${activity(id)}/schedule-changes`, {
    date,
    time,
    place,
    reason,
    duration,
    arrival,
    placeLocation,
  });
export const feedback = (_db: Database, id: string, reason: string) =>
  mutate(`${activity(id)}/feedback`, { reason });
export function publish(_db: Database, draft: Draft, voiceDraftVersion?: string | null) {
  if (draft.kind === "team") {
    const body: CreateTeamInput = {
      title: draft.title,
      description: draft.description,
      cover: draft.cover,
      place: draft.place,
      placeLocation: draft.placeLocation,
      time: draft.time,
      cycle: draft.cycle,
    };
    return mutate("/teams", body, "POST", draft.id, voiceDraftVersion);
  }
  const body: CreateActivityInput = {
    title: draft.title,
    description: draft.description,
      cover: draft.cover,
    place: draft.place,
    placeLocation: draft.placeLocation,
    time: draft.time,
    date: draft.date,
    recognition: draft.recognition,
    recognitionAudio: draft.recognitionAudio,
    messageAudio: draft.messageAudio,
    contactByPhone: draft.contactByPhone,
    capacity: Number(draft.capacity),
    durationHours: draft.duration.trim() ? Number(draft.duration) : undefined,
    effort: draft.effort,
    cost: draft.cost,
    costAudio: draft.costAudio,
    accessibility: draft.accessibility,
    trip: draft.trip
      ? {
          destination: draft.destination,
          destinationLocation: draft.destinationLocation,
          arrival: draft.arrival,
          recognition: draft.destinationRecognition,
          recognitionAudio: draft.destinationRecognitionAudio,
          allowDestination: draft.allowDestination,
        }
      : undefined,
  };
  return mutate("/activities", body, "POST", draft.id, voiceDraftVersion);
}

export const updateActivityCover = (id: string, cover: string) => mutate(`${activity(id)}/cover`, { cover }, "PUT");

export const readNotices = (_db: Database, ids: string[]) => mutate("/commands", {action:"readNotices",args:[ids]});

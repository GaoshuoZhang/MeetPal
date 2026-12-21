import { z } from "zod";
import { plan, venue, cover, voice, accessibility, invitationTitle } from "./validation";
import type {
  CreateActivityInput,
  CreateTeamInput,
  TeamPatchInput,
} from "@meetpal/domain";
export const resourceId = z.uuidv4();
const text = (max = 120) => z.string().trim().min(1).max(max);
export const createTeam: z.ZodType<CreateTeamInput> = plan.strict();
export const teamPatch: z.ZodType<TeamPatchInput> = plan
  .partial()
  .extend({ version: z.number().int().positive() })
  .strict()
  .refine((p) => Object.keys(p).length > 1, "请填写需要修改的资料。");
export const createActivity: z.ZodType<CreateActivityInput> = z
  .object({
    title: invitationTitle,
    description: text(500),
    cover: cover.optional(),
    date: z.iso.date(),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    place: text(),
    placeLocation: venue.optional(),
    recognition: z.string().max(120),
    recognitionAudio: voice.optional(),
    messageAudio: voice.optional(),
    contactByPhone: z.boolean().optional(),
    capacity: z.number().int().min(0).max(99),
    durationHours: z.number().positive().max(999).optional(),
    effort: text(),
    cost: text(),
    costAudio: voice.optional(),
    accessibility,
    trip: z
      .object({
        destination: text(),
        destinationLocation: venue.optional(),
        arrival: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        recognition: z.string().max(120),
    recognitionAudio: voice.optional(),
        allowDestination: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();
export const listQuery = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    scope: z.enum(["public", "mine"]).default("public"),
  })
  .strict();
export const membershipInput = z.object({ joined: z.boolean() }).strict();
export const voteInput = z
  .object({ choice: z.enum(["yes", "no", "unsure"]) })
  .strict();
export const registrationInput = z
  .object({
    meeting: z.enum(["origin", "destination"]),
  })
  .strict();
export const absenceInput = z
  .object({ attendance: z.literal("unavailable") })
  .strict();
export const attendanceInput = z.object({ present: z.boolean() }).strict();
export const completionInput = z
  .object({ held: z.boolean(), checked: z.boolean() })
  .strict();
export const reasonInput = z.object({ reason: text(500) }).strict();
export const feedbackInput = z.object({ reason: text(1000) }).strict();
export const scheduleInput = z
  .object({
    date: z.iso.date(),
    time: z.string().max(5),
    place: text(),
    placeLocation: venue.optional(),
    reason: text(500),
    duration: z.string().max(8),
    arrival: z.string().max(5),
  })
  .strict();

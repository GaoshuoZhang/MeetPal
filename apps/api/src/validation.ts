import { z } from "zod";
import { supportedCity, validInvitationTitle } from "@meetpal/domain";
const text = (max = 120) => z.string().trim().min(1).max(max);
const cityName = text(80).transform((value, ctx) => {
  const city = supportedCity(value);
  if (city) return city;
  ctx.addIssue({
    code: "custom",
    message: "请选择中国大陆城市、香港、澳门或台湾。",
  });
  return z.NEVER;
});
const id = text(64).regex(/^[a-zA-Z0-9_-]+$/);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const cycle = z.object({
  kind: z.enum(["daily", "weekly", "monthly"]),
  calendar: z.enum(["solar", "lunar"]),
  days: z.array(z.number().int().min(0).max(31)).max(31),
});
export const venue = z.object({
  id: text(100),
  name: text(),
  address: z.string().max(500),
  city: cityName,
  province: z.string().max(80).optional(),
  district: z.string().max(80).optional(),
  township: z.string().max(80).optional(),
  adcode: z.string().regex(/^\d{6,12}$/),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  coordinateSystem: z.enum(["gcj02", "wgs84"]),
});
export const regions = z
  .array(
    z.object({
      name: text(80),
      adcode: z.string().regex(/^\d{6,12}$/),
      level: z.enum(["province", "city", "district", "street"]),
    }),
  )
  .max(4);
export const voice = z.string().regex(/^$|^\/api\/v1\/voices\/[a-f0-9-]{36}$/);
export const accessibility = z.array(z.enum(["轮椅友好","拐杖友好","视障友好","听障友好","其它残障友好"])).max(5).optional();
export const cover = z.string().regex(/^$|^\/api\/v1\/covers\/[a-f0-9-]{36}$/);
export const invitationTitle = text(60).refine(validInvitationTitle, "名称至少2个汉字");
export const plan = z.object({
  title: invitationTitle,
  description: z.string().max(500),
  cover: cover.optional(),
  place: text(),
  placeLocation: venue.optional(),
  time,
  cycle,
});
export const draftInput = plan.extend({
  id,
  step: z.number().int().min(0).max(20),
  kind: z.enum(["team", "activity"]),
  date: z.string().max(10),
  recognition: z.string().max(120),
  recognitionAudio: voice.optional(),
  messageAudio: voice.optional(),
  contactByPhone: z.boolean().optional(),
  capacity: z.string().max(2),
  duration: z.string().max(8),
  effort: z.string().max(120),
  cost: z.string().max(120),
  costAudio: voice.optional(),
  accessibility,
  trip: z.boolean(),
  destination: z.string().max(120),
  destinationLocation: venue.optional(),
  arrival: z.string().max(5),
  destinationRecognition: z.string().max(120),
  destinationRecognitionAudio: voice.optional(),
  allowDestination: z.boolean(),
  version: z.number().int().positive().optional(),
});
export const commands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("readNotices"), args: z.tuple([z.array(id).max(100)]) }),
  z.object({ action: z.literal("updateActivityCover"), args: z.tuple([id, cover]) }),
  z.object({ action: z.literal("joinTeam"), args: z.tuple([id, z.boolean()]) }),
  z.object({
    action: z.literal("editTeam"),
    args: z.tuple([id, plan, z.number().int().positive()]),
  }),
  z.object({
    action: z.literal("vote"),
    args: z.tuple([id, z.enum(["yes", "no", "unsure"])]),
  }),
  z.object({
    action: z.literal("register"),
    args: z.tuple([id, z.enum(["origin", "destination"])]),
  }),
  z.object({ action: z.literal("cancelRegistration"), args: z.tuple([id]) }),
  z.object({ action: z.literal("cannotAttend"), args: z.tuple([id]) }),
  z.object({
    action: z.literal("markAttendance"),
    args: z.tuple([id, id, z.boolean()]),
  }),
  z.object({
    action: z.literal("finishActivity"),
    args: z.tuple([id, z.boolean(), z.boolean()]),
  }),
  z.object({
    action: z.literal("cancelActivity"),
    args: z.tuple([id, text(500)]),
  }),
  z.object({
    action: z.literal("reschedule"),
    args: z.tuple([
      id,
      z.string().max(10),
      time,
      text(),
      text(500),
      z.string().max(8),
      z.string().max(5),
      venue.optional(),
    ]),
  }),
  z.object({ action: z.literal("feedback"), args: z.tuple([id, text(1000)]) }),
  z.object({ action: z.literal("publish"), args: z.tuple([draftInput]) }),
]);
export const credentials = z.object({
  username: text(64).regex(/^[a-zA-Z0-9_.@-]{3,64}$/),
  password: z.string().min(8).max(128),
  name: text(30).optional(),
});
export const locationInput = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  })
  .optional();
export const snapshotInput = z.object({
  coordinates: locationInput,
  rawCoordinates: locationInput,
  scope: regions.optional(),
  approximateCoordinates: locationInput,
  city: cityName.optional(),
  locatedCity: z.union([z.literal("海外"), cityName]).optional(),
});
export const opsAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("visibility"),
    kind: z.enum(["team", "activity"]),
    id,
    hidden: z.boolean(),
    reason: text(500),
  }),
  z.object({
    action: z.literal("userStatus"),
    id,
    disabled: z.boolean(),
    reason: text(500),
  }),
  z.object({ action: z.literal("resolveFeedback"), id, response: text(1000) }),
]);

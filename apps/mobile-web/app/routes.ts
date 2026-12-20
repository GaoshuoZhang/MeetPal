import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("teams/:id", "routes/team.tsx"),
  route("teams/:id/edit", "routes/team-edit.tsx"),
  route("activities/:id", "routes/activity.tsx"),
  route("start", "routes/start.tsx"),
  route("start/voice", "routes/voice-invitation.tsx"),
  route("start/:kind", "routes/create.tsx"),
  route("me", "routes/me.tsx"),
  route("me/profile", "routes/profile.tsx"),
  route("me/teams", "routes/my-teams.tsx"),
  route("me/records", "routes/records.tsx"),
  route("me/records/:id", "routes/record.tsx"),
  route("me/notices", "routes/notices.tsx"),
  route("manage/activities/:id", "routes/manage.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;

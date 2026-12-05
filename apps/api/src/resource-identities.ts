import ids from "./seed-identities.json";
import type {
  Activity,
  Database,
  Notice,
  Proposal,
  Team,
  Feedback,
} from "@meetpal/domain";

export const seedIds: Record<
  "user" | "team" | "activity",
  Record<string, string>
> = ids;
export const userId = (id: string) => seedIds.user[id] || id;
export const teamId = (id: string) => seedIds.team[id] || id;
export const activityId = (id: string) => seedIds.activity[id] || id;
const users = <T>(value: Record<string, T>) =>
  Object.fromEntries(
    Object.entries(value).map(([id, data]) => [userId(id), data]),
  );
export const teamIds = (t: Team): Team => ({
  ...t,
  id: teamId(t.id),
  creatorId: t.creatorId ? userId(t.creatorId) : undefined,
  members: users(t.members || {}),
});
export const activityIds = (a: Activity): Activity => ({
  ...a,
  id: activityId(a.id),
  hostId: userId(a.hostId),
  registrations: users(a.registrations || {}),
});
export const proposalIds = (p: Proposal): Proposal => ({
  ...p,
  teamId: teamId(p.teamId),
  author: userId(p.author),
  candidates: p.candidates.map(userId),
  votes: users(p.votes),
});
export function resourceHref(href: string) {
  return href.replace(
    /\/(teams|activities|records)\/([^/?#]+)/g,
    (match, kind: string, id: string) =>
      `/${kind}/${kind === "teams" ? teamId(id) : activityId(id)}`,
  );
}
export const noticeIds = (n: Notice): Notice => ({
  ...n,
  userId: userId(n.userId),
  href: resourceHref(n.href),
});
export const feedbackIds = (f: Feedback): Feedback => ({
  ...f,
  userId: userId(f.userId),
  activityId: activityId(f.activityId),
});
export function seedResourceIds(db: Database): Database {
  return {
    ...db,
    identity: userId(db.identity),
    teams: db.teams.map(teamIds),
    activities: db.activities.map(activityIds),
    proposals: db.proposals.map(proposalIds),
    notices: db.notices.map(noticeIds),
  };
}

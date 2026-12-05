import { useParams } from "react-router";
import InvitationForm from "../components/invitation-form";
import { useApp } from "../data/store";
import { Empty } from "../components/ui";
export default function TeamEdit() {
  const { id } = useParams(),
    db = useApp(),
    team = db.teams.find((t) => t.id === id);
  return team ? (
    <InvitationForm key={`${team.id}:${db.identity}`} kind="team" team={team} />
  ) : (
    <div className="content-pad">
      <Empty title="这个小队暂时找不到了" />
    </div>
  );
}

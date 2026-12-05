import { useParams } from "react-router";
import { useState } from "react";
import InvitationForm from "../components/invitation-form";
import { useApp, apiRepository } from "../data/store";
import { Empty } from "../components/ui";
export default function Create() {
  const { kind } = useParams(),
    db = useApp();
  const [scope, setScope] = useState({ identity: db.identity, revision: 0 });
  if (scope.identity !== db.identity) {
    // Login from the anonymous introduction resumes an existing account draft.
    // With no saved draft, keep the instance so the pending start step can finish.
    const restore =
      scope.identity || apiRepository.getDraft(`${db.identity}:${kind}`);
    setScope({
      identity: db.identity,
      revision: scope.revision + (restore ? 1 : 0),
    });
  }
  if (kind !== "team" && kind !== "activity")
    return (
      <div className="content-pad">
        <Empty title="请选择要发起的邀约类型" />
      </div>
    );
  return <InvitationForm key={`${kind}:${scope.revision}`} kind={kind} />;
}

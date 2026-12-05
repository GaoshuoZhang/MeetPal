import { dateLabel } from "../data/calendar";
import { InvitationText } from "./transitions";

export function InvitationDate({resource, date, enabled = true}: {resource: string; date: string; enabled?: boolean}) {
  return <>
    <InvitationText resource={resource} part="month" enabled={enabled}><span className="invitation-date-part">{Number(date.slice(5, 7))}月</span></InvitationText>
    <InvitationText resource={resource} part="day" enabled={enabled}><span className="invitation-date-part">{Number(date.slice(8, 10))}</span></InvitationText>日{" "}
    <InvitationText resource={resource} part="weekday" enabled={enabled}><span className="invitation-date-part">{dateLabel(date).split(" ")[1]}</span></InvitationText>
  </>;
}

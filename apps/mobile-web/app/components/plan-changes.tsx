import { dateLabel } from "../data/calendar";
function readable(value: string) {
  return value.replace(/\d{4}-\d{2}-\d{2}/g, date => dateLabel(date));
}
export function PlanChanges({ changes }: { changes: string[] }) {
  return <>{changes.map((change, index) => {
    const match = /^原安排：([\s\S]*?)。现安排：([\s\S]*?)。原因：([\s\S]*)$/.exec(change);
    return <section className="notice plan-change" key={index}>
      <h3>安排有更新</h3>
      {match ? <dl>
        <div><dt>原定</dt><dd>{readable(match[1])}</dd></div>
        <div><dt>改为</dt><dd>{readable(match[2])}</dd></div>
        <div><dt>原因</dt><dd>{match[3]}</dd></div>
      </dl> : <p>{change}</p>}
    </section>;
  })}</>;
}

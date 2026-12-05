import { useApp } from "../data/store";
export function UnreadBadge() {
  const db=useApp(), count=db.notices.filter(n=>n.userId===db.identity&&!n.readAt).length;
  return count ? <span className="unread-badge" aria-label={`${count}条未读通知`}>{count>99?'99+':count}</span> : null;
}

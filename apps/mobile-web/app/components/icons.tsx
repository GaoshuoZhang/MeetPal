import {
  CalendarOutlined,
  CalendarFilled,
  PlusCircleFilled,
  PlusCircleOutlined,
  UserOutlined,
  LeftOutlined,
  RightOutlined,
  EnvironmentOutlined,
  CloseOutlined,
  CloseCircleFilled,
} from "@ant-design/icons";

const icons = {
  activities: CalendarOutlined,
  start: PlusCircleOutlined,
  me: UserOutlined,
  back: LeftOutlined,
  next: RightOutlined,
  location: EnvironmentOutlined,
  close: CloseOutlined,
  clear: CloseCircleFilled,
};

export function Icon({ name, filled = false }: { name: keyof typeof icons; filled?: boolean }) {
  if (name === "me") return <span className="ui-icon anticon" aria-hidden="true"><svg viewBox="0 0 24 24" width="1em" height="1em" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="6.5" r="3.5" /><path d="M4 21v-2a8 8 0 0 1 16 0v2Z" /></svg></span>;
  const Component = filled && name === "activities" ? CalendarFilled : filled && name === "start" ? PlusCircleFilled : icons[name];
  return <Component className="ui-icon" aria-hidden="true" />;
}

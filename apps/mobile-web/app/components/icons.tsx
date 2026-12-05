import {
  CalendarOutlined,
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

export function Icon({ name }: { name: keyof typeof icons }) {
  const Component = icons[name];
  return <Component className="ui-icon" aria-hidden="true" />;
}

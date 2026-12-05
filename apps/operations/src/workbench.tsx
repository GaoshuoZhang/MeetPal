import { useEffect, useState, useDeferredValue } from "react";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Layout,
  Menu,
  Modal,
  Select,
  Space,
  Statistic,
  Table,
  Tag,
} from "antd";
import type { TableProps } from "antd";
import {
  activityState,
  cycleLabel,
  dateLabel,
  nextDates,
  statusLabel,
  fieldNames,
  changeValue,
  supportedCities,
  type Activity,
  type Team,
  type Proposal,
  type Place,
} from "@meetpal/domain";
import {
  api,
  ApiError,
  type State,
  type Resident,
  type Ticket,
  type Audit,
} from "./api";

const sections = [
  ["overview", "工作台", "查看社区的近期安排和待办事项"],
  ["activities", "活动管理", "查看单次活动、报名名单和到场情况"],
  ["teams", "小队管理", "所有开放的长期计划，成员共同维护"],
  ["proposals", "小队提议", "查看成员表决与资料变更结果"],
  ["feedback", "居民反馈", "核对问题并回复，居民会收到通知"],
  ["users", "居民账号", "管理账号使用状态"],
  ["places", "公共地点", "维护城市、集合地点和地图坐标"],
  ["audit", "操作日志", "查看居民操作和后台处理记录"],
] as const;
type Section = (typeof sections)[number][0];
type Action =
  | {
      action: "visibility";
      kind: "team" | "activity";
      id: string;
      hidden: boolean;
      reason?: string;
    }
  | { action: "userStatus"; id: string; disabled: boolean; reason?: string }
  | { action: "resolveFeedback"; id: string; response?: string };
type Detail =
  | { kind: "team"; value: Team }
  | { kind: "activity"; value: Activity }
  | { kind: "proposal"; value: Proposal }
  | { kind: "audit"; value: Audit };
const stamp = (at: string) =>
  new Date(at).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });
const statusNames: Record<string, string> = {
  pending: "等待表态",
  approved: "已通过",
  rejected: "未通过",
  stale: "已失效",
};
const actions: Record<string, string> = {
  joinTeam: "加入 / 离开小队",
  editTeam: "调整小队计划",
  vote: "小队表决",
  register: "活动报名",
  cancelRegistration: "取消报名",
  cannotAttend: "告知无法到场",
  markAttendance: "确认到场",
  finishActivity: "结束活动",
  cancelActivity: "取消活动",
  reschedule: "调整活动",
  feedback: "提交反馈",
  publish: "发布邀约",
  "ops.visibility": "调整内容展示",
  "ops.userStatus": "调整账号状态",
  "ops.resolveFeedback": "回复反馈",
  "ops.place": "维护公共地点",
};
const attendance: Record<string, string> = {
  present: "已到场",
  pending: "待核对",
  absent: "未到场",
  unavailable: "已告知来不了",
};
export default function Workbench({
  onSignedOut,
}: {
  onSignedOut: () => void;
}) {
  const [session, setSession] = useState<{ name: string } | null | undefined>(
      undefined,
    ),
    [data, setData] = useState<State>(),
    [page, setPage] = useState<Section>("overview");
  const [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const query = useDeferredValue(search.trim().toLowerCase());
  const [detail, setDetail] = useState<Detail>(),
    [action, setAction] = useState<Action>(),
    [actionText, setActionText] = useState(""),
    [saving, setSaving] = useState(false),
    [actionError, setActionError] = useState("");
  const [place, setPlace] = useState<Partial<Place>>(),
    [placeForm] = Form.useForm();
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const [user, state] = await Promise.all([
        api<{ name: string }>("/auth/session"),
        api<State>("/state"),
      ]);
      setSession(user);
      setData(state);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setSession(null);
        onSignedOut();
        setData(undefined);
      } else setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    setSearch("");
    setFilter("all");
    setMessage("");
    setError("");
    document.title = `${sections.find((s) => s[0] === page)?.[1]} · 老友来运营后台`;
  }, [page]);
  const name = (id: string) => data?.names[id] || "未知用户";
  const match = (...values: unknown[]) =>
    !query ||
    values.some((v) =>
      String(v ?? "")
        .toLowerCase()
        .includes(query),
    );
  const begin = (next: Action) => {
    setAction(next);
    setActionText("");
    setActionError("");
  };
  const openPlace = (value: Partial<Place>) => {
    setPlace(value);
    setActionError("");
    placeForm.resetFields();
    placeForm.setFieldsValue({ active: true, ...value });
  };
  async function mutate(payload: unknown) {
    if (saving) return;
    setSaving(true);
    setActionError("");
    try {
      await api("/actions", payload);
      setAction(undefined);
      setPlace(undefined);
      setMessage("已保存，相关记录已更新。");
      await refresh();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  if (session === null) return null;
  if (!data || !session)
    return (
      <main className="boot">
        <h1>老友来 · 运营后台</h1>
        {error ? (
          <>
            <Alert type="error" title={error} />
            <Button onClick={() => void refresh()}>重新连接</Button>
          </>
        ) : (
          <p role="status">正在加载工作台…</p>
        )}
      </main>
    );
  const teamColumns: TableProps<Team>["columns"] = [
    {
      title: "小队",
      dataIndex: "title",
      render: (_, t) => (
        <Button
          type="link"
          onClick={() => setDetail({ kind: "team", value: t })}
        >
          {t.title}
        </Button>
      ),
    },
    {
      title: "见面周期",
      render: (_, t) => (
        <>
          {cycleLabel(t.cycle)}
          <div className="muted">
            {t.time} · {t.place}
          </div>
        </>
      ),
    },
    { title: "成员", render: (_, t) => `${Object.keys(t.members).length}人` },
    {
      title: "下次安排",
      render: (_, t) => dateLabel(nextDates(t.cycle, t.time, data.now, 1)[0]),
    },
    {
      title: "展示状态",
      render: (_, t) => (
        <Tag color={t.hidden ? "red" : "green"}>
          {t.hidden ? "暂停展示" : "公开"}
        </Tag>
      ),
    },
    {
      title: "操作",
      render: (_, t) => (
        <Button
          danger={!t.hidden}
          onClick={() =>
            begin({
              action: "visibility",
              kind: "team",
              id: t.id,
              hidden: !t.hidden,
            })
          }
        >
          {t.hidden ? "恢复展示" : "暂停展示"}
        </Button>
      ),
    },
  ];
  const activityColumns: TableProps<Activity>["columns"] = [
    {
      title: "活动",
      dataIndex: "title",
      render: (_, a) => (
        <Button
          type="link"
          onClick={() => setDetail({ kind: "activity", value: a })}
        >
          {a.title}
        </Button>
      ),
    },
    {
      title: "开始时间",
      render: (_, a) => (
        <>
          {a.date} {a.time}
          <div className="muted">
            {a.durationHours ? `预计${a.durationHours}小时` : "时长未填写"}
          </div>
        </>
      ),
      sorter: (a, b) =>
        `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`),
    },
    { title: "发起人", render: (_, a) => name(a.hostId) },
    {
      title: "报名 / 名额",
      render: (_, a) =>
        `${Object.keys(a.registrations).length} / ${a.capacity}`,
    },
    {
      title: "状态",
      render: (_, a) => (
        <Space>
          <Tag>{statusLabel(a, data.now)}</Tag>
          {a.hidden && <Tag color="red">暂停展示</Tag>}
        </Space>
      ),
    },
    {
      title: "操作",
      render: (_, a) => (
        <Button
          danger={!a.hidden}
          onClick={() =>
            begin({
              action: "visibility",
              kind: "activity",
              id: a.id,
              hidden: !a.hidden,
            })
          }
        >
          {a.hidden ? "恢复展示" : "暂停展示"}
        </Button>
      ),
    },
  ];
  const proposalColumns: TableProps<Proposal>["columns"] = [
    {
      title: "所属小队",
      render: (_, p) => data.teams.find((t) => t.id === p.teamId)?.title,
    },
    { title: "提议人", render: (_, p) => name(p.author) },
    {
      title: "调整内容",
      render: (_, p) => (
        <Button
          type="link"
          onClick={() => setDetail({ kind: "proposal", value: p })}
        >
          {Object.keys(p.after)
            .map((k) => fieldNames[k])
            .join("、")}
        </Button>
      ),
    },
    {
      title: "赞同 / 不赞同 / 不清楚",
      render: (_, p) =>
        ["yes", "no", "unsure"]
          .map((v) => Object.values(p.votes).filter((x) => x === v).length)
          .join(" / "),
    },
    { title: "门槛", render: (_, p) => `${p.threshold}票` },
    {
      title: "结果",
      render: (_, p) => (
        <Tag
          color={
            p.status === "pending"
              ? "orange"
              : p.status === "approved"
                ? "green"
                : "default"
          }
        >
          {statusNames[p.status]}
        </Tag>
      ),
    },
  ];
  const userColumns: TableProps<Resident>["columns"] = [
    { title: "称呼", dataIndex: "name" },
    { title: "账号", dataIndex: "username" },
    { title: "加入时间", render: (_, u) => stamp(u.createdAt) },
    {
      title: "已加入小队",
      render: (_, u) => data.teams.filter((t) => t.members[u.id]).length,
    },
    {
      title: "状态",
      render: (_, u) => (
        <Tag color={u.disabled ? "red" : "green"}>
          {u.disabled ? "已暂停" : "正常"}
        </Tag>
      ),
    },
    {
      title: "操作",
      render: (_, u) => (
        <Button
          danger={!u.disabled}
          onClick={() =>
            begin({ action: "userStatus", id: u.id, disabled: !u.disabled })
          }
        >
          {u.disabled ? "恢复账号" : "暂停账号"}
        </Button>
      ),
    },
  ];
  const feedbackColumns: TableProps<Ticket>["columns"] = [
    {
      title: "反馈内容",
      render: (_, f) => (
        <div className="feedback-copy">
          <strong>
            {data.activities.find((a) => a.id === f.activityId)?.title ||
              "活动记录"}
          </strong>
          <p>{f.data.reason}</p>
          {f.response && <p className="muted">回复：{f.response}</p>}
        </div>
      ),
    },
    { title: "提交人", render: (_, f) => name(f.userId) },
    { title: "收到时间", render: (_, f) => stamp(f.createdAt) },
    {
      title: "状态",
      render: (_, f) => (
        <Tag color={f.status === "pending" ? "orange" : "green"}>
          {f.status === "pending" ? "待处理" : "已回复"}
        </Tag>
      ),
    },
    {
      title: "操作",
      render: (_, f) => (
        <Button
          disabled={f.status === "resolved"}
          type="primary"
          onClick={() => begin({ action: "resolveFeedback", id: f.id })}
        >
          核对并回复
        </Button>
      ),
    },
  ];
  const placeColumns: TableProps<Place>["columns"] = [
    { title: "公共地点", dataIndex: "name" },
    { title: "城市", dataIndex: "city" },
    {
      title: "纬度 / 经度",
      render: (_, p) => `${p.latitude} / ${p.longitude}`,
    },
    {
      title: "状态",
      render: (_, p) => <Tag>{p.active ? "可选用" : "已停用"}</Tag>,
    },
    {
      title: "操作",
      render: (_, p) => <Button onClick={() => openPlace(p)}>编辑地点</Button>,
    },
  ];
  const auditColumns: TableProps<Audit>["columns"] = [
    { title: "时间", render: (_, a) => stamp(a.createdAt) },
    { title: "操作人", render: (_, a) => name(a.actorId) },
    { title: "操作", render: (_, a) => actions[a.action] || a.action },
    {
      title: "关联对象",
      render: (_, a) =>
        data.teams.find((t) => t.id === a.targetId)?.title ||
        data.activities.find((t) => t.id === a.targetId)?.title ||
        data.names[a.targetId] ||
        a.targetId.slice(0, 12),
    },
    {
      title: "详情",
      render: (_, a) => (
        <Button
          type="link"
          onClick={() => setDetail({ kind: "audit", value: a })}
        >
          查看记录
        </Button>
      ),
    },
  ];
  const title = sections.find((s) => s[0] === page)!;
  const pending = data.feedback.filter((f) => f.status === "pending").length;
  const tableProps = {
    rowKey: "id",
    loading,
    scroll: { x: 850 },
    pagination: {
      pageSize: 8,
      showSizeChanger: false,
      showTotal: (n: number) => `共 ${n} 条`,
    },
  };
  return (
    <Layout className="workspace" hasSider>
      <aside className="sidebar">
        <div className="ops-brand">
          <b className="brand-mark">来</b>
          <div>
            <strong>老友来</strong>
            <small>社区运营工作台</small>
          </div>
        </div>
        <Menu
          selectedKeys={[page]}
          mode="inline"
          items={sections.map(([key, label]) => ({
            key,
            label: (
              <span>
                {label}
                {key === "feedback" && pending > 0 ? (
                  <span className="pending-badge">{pending}</span>
                ) : null}
              </span>
            ),
          }))}
          onClick={({ key }) => setPage(key as Section)}
        />
        <p className="sidebar-note">一起见面，好好相处。</p>
      </aside>
      <Layout>
        <header className="topbar">
          <span>老友来 / 社区运营</span>
          <Space>
            <span>{session.name}</span>
            <Button
              onClick={async () => {
                try {
                  await api("/auth/logout", {});
                  setSession(null);
                  setData(undefined);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              退出登录
            </Button>
          </Space>
        </header>
        <Layout.Content className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">
                社区日常 /{" "}
                {new Date(data.now).toLocaleDateString("zh-CN", {
                  timeZone: "Asia/Shanghai",
                })}
              </p>
              <h1>{title[1]}</h1>
              <p className="muted">{title[2]}</p>
            </div>
            <Button loading={loading} onClick={() => void refresh()}>
              刷新数据
            </Button>
          </div>
          {error && <Alert showIcon type="error" title={error} />}{" "}
          {message && (
            <Alert showIcon type="success" title={message} closable />
          )}
          {page === "overview" ? (
            <>
              <div className="stats">
                {[
                  ["居民账号", data.users.length, "位居民"],
                  [
                    "开放小队",
                    data.teams.filter((t) => !t.hidden).length,
                    "份长期计划",
                  ],
                  [
                    "近期活动",
                    data.activities.filter(
                      (a) => activityState(a, data.now) === "upcoming",
                    ).length,
                    "场尚未开始",
                  ],
                  ["待处理反馈", pending, "条等待核对"],
                ].map(([label, value, note]) => (
                  <Card key={label}>
                    <Statistic title={label} value={value} />
                    <p className="muted">{note}</p>
                  </Card>
                ))}
              </div>
              <div className="overview-grid">
                <Card
                  title="最近的活动"
                  extra={
                    <Button type="link" onClick={() => setPage("activities")}>
                      全部活动
                    </Button>
                  }
                >
                  <Table<Activity>
                    {...tableProps}
                    pagination={false}
                    scroll={{ x: 640 }}
                    columns={activityColumns.slice(0, 5)}
                    dataSource={[...data.activities]
                      .sort(
                        (a, b) =>
                          Math.abs(
                            Date.parse(`${a.date}T${a.time}:00+08:00`) -
                              Date.parse(data.now),
                          ) -
                          Math.abs(
                            Date.parse(`${b.date}T${b.time}:00+08:00`) -
                              Date.parse(data.now),
                          ),
                      )
                      .slice(0, 5)}
                  />
                </Card>
                <Card title="今天要留意">
                  <div className="todo">
                    <span>01</span>
                    <div>
                      <h3>及时回应居民</h3>
                      <p className="muted">
                        {pending
                          ? `${pending}条反馈等待核对，回复后会通知居民。`
                          : "目前没有待处理反馈。"}
                      </p>
                      <Button onClick={() => setPage("feedback")}>
                        查看居民反馈
                      </Button>
                    </div>
                  </div>
                  <div className="todo">
                    <span>02</span>
                    <div>
                      <h3>关注共同计划</h3>
                      <p className="muted">
                        {
                          data.proposals.filter((p) => p.status === "pending")
                            .length
                        }
                        项小队提议正在等待成员表态。
                      </p>
                      <Button onClick={() => setPage("proposals")}>
                        查看小队提议
                      </Button>
                    </div>
                  </div>
                </Card>
              </div>
            </>
          ) : (
            <Card>
              <div className="table-toolbar">
                <Input
                  allowClear
                  aria-label="搜索当前列表"
                  placeholder="搜索名称、账号或内容"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ maxWidth: 320 }}
                />
                {[
                  "activities",
                  "teams",
                  "feedback",
                  "users",
                  "proposals",
                ].includes(page) && (
                  <Select
                    aria-label="筛选状态"
                    value={filter}
                    onChange={setFilter}
                    style={{ width: 160 }}
                    options={
                      page === "feedback"
                        ? [
                            { value: "all", label: "全部反馈" },
                            { value: "pending", label: "待处理" },
                            { value: "resolved", label: "已回复" },
                          ]
                        : page === "proposals"
                          ? [
                              { value: "all", label: "全部提议" },
                              ...Object.entries(statusNames).map(
                                ([value, label]) => ({ value, label }),
                              ),
                            ]
                          : page === "activities"
                            ? [
                                { value: "all", label: "全部活动" },
                                { value: "upcoming", label: "尚未开始" },
                                { value: "started", label: "已开始" },
                                { value: "ended", label: "已结束" },
                                { value: "hidden", label: "暂停展示" },
                              ]
                            : [
                                { value: "all", label: "全部状态" },
                                { value: "active", label: "正常 / 公开" },
                                { value: "hidden", label: "已暂停" },
                              ]
                    }
                  />
                )}{" "}
                {page === "places" && (
                  <Button type="primary" onClick={() => openPlace({})}>
                    新增公共地点
                  </Button>
                )}
              </div>
              {page === "teams" && (
                <Table<Team>
                  {...tableProps}
                  columns={teamColumns}
                  dataSource={data.teams.filter(
                    (t) =>
                      match(t.title, t.place) &&
                      (filter === "all" ||
                        (filter === "hidden" ? t.hidden : !t.hidden)),
                  )}
                />
              )}
              {page === "activities" && (
                <Table<Activity>
                  {...tableProps}
                  columns={activityColumns}
                  dataSource={data.activities.filter(
                    (a) =>
                      match(a.title, name(a.hostId), a.place) &&
                      (filter === "all" ||
                        (filter === "hidden"
                          ? a.hidden
                          : activityState(a, data.now) === filter)),
                  )}
                />
              )}
              {page === "proposals" && (
                <Table<Proposal>
                  {...tableProps}
                  columns={proposalColumns}
                  dataSource={data.proposals.filter(
                    (p) =>
                      match(
                        data.teams.find((t) => t.id === p.teamId)?.title,
                        name(p.author),
                      ) &&
                      (filter === "all" || p.status === filter),
                  )}
                />
              )}
              {page === "users" && (
                <Table<Resident>
                  {...tableProps}
                  columns={userColumns}
                  dataSource={data.users.filter(
                    (u) =>
                      match(u.name, u.username) &&
                      (filter === "all" ||
                        (filter === "hidden" ? u.disabled : !u.disabled)),
                  )}
                />
              )}
              {page === "feedback" && (
                <Table<Ticket>
                  {...tableProps}
                  columns={feedbackColumns}
                  dataSource={data.feedback.filter(
                    (f) =>
                      match(f.data.reason, name(f.userId), f.response) &&
                      (filter === "all" || f.status === filter),
                  )}
                />
              )}
              {page === "places" && (
                <Table<Place>
                  {...tableProps}
                  columns={placeColumns}
                  dataSource={data.places.filter((p) => match(p.name, p.city))}
                />
              )}
              {page === "audit" && (
                <>
                  <p className="muted">最近200条操作记录</p>
                  <Table<Audit>
                    {...tableProps}
                    columns={auditColumns}
                    dataSource={data.audit.filter((a) =>
                      match(name(a.actorId), actions[a.action], a.targetId),
                    )}
                  />
                </>
              )}
            </Card>
          )}
          <footer className="page-footer">
            老友来 MeetPal · 每个安排，都连接着真实的邻里。
          </footer>
        </Layout.Content>
      </Layout>
      <Modal
        open={!!action}
        title={
          action?.action === "resolveFeedback"
            ? "核对并回复居民"
            : action?.action === "userStatus"
              ? action.disabled
                ? "暂停居民账号"
                : "恢复居民账号"
              : action?.hidden
                ? "暂停内容展示"
                : "恢复内容展示"
        }
        onCancel={() => !saving && setAction(undefined)}
        confirmLoading={saving}
        okText="确认并保存"
        cancelText="返回"
        onOk={() => {
          if (!actionText.trim()) {
            setActionError("请填写处理说明。");
            return;
          }
          void mutate({
            ...action,
            ...(action?.action === "resolveFeedback"
              ? { response: actionText }
              : { reason: actionText }),
          });
        }}
      >
        <p>
          {action?.action === "resolveFeedback"
            ? "说明核对结果和后续安排，居民会收到这条回复。"
            : action?.action === "userStatus"
              ? "暂停后，该居民不能登录、报名或发起邀约，已有活动与记录保留。"
              : "暂停后从发现列表移除，已加入或报名的居民仍能查看自己的记录。"}
        </p>
        <label htmlFor="handling-note">
          {action?.action === "resolveFeedback" ? "回复内容" : "处理原因"}
        </label>
        <Input.TextArea
          id="handling-note"
          rows={4}
          maxLength={500}
          showCount
          value={actionText}
          onChange={(e) => setActionText(e.target.value)}
        />
        {actionError && <Alert type="error" title={actionError} />}
      </Modal>
      <Modal
        open={!!place}
        title={place?.id ? "编辑公共地点" : "新增公共地点"}
        onCancel={() => !saving && setPlace(undefined)}
        confirmLoading={saving}
        okText="保存地点"
        cancelText="返回"
        onOk={() => placeForm.submit()}
      >
        <Form
          form={placeForm}
          layout="vertical"
          onFinish={(values) =>
            void mutate({
              action: "place",
              ...values,
              id: place?.id,
              latitude: Number(values.latitude),
              longitude: Number(values.longitude),
            })
          }
        >
          <Form.Item
            name="name"
            label="地点名称"
            rules={[{ required: true, message: "请填写公共地点" }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item
            name="city"
            label="所在城市"
            rules={[{ required: true, message: "请选择城市或地区" }]}
          >
            <Select
              showSearch={{ optionFilterProp: "label" }}
              placeholder="中国大陆城市 / 香港 / 澳门 / 台湾"
              options={supportedCities.map((city) => ({
                label: city,
                value: city,
              }))}
            />
          </Form.Item>
          <div className="coordinate-fields">
            <Form.Item
              name="latitude"
              label="纬度（-90到90）"
              rules={[{ required: true, message: "请填写纬度" }]}
            >
              <Input type="number" min={-90} max={90} step="any" />
            </Form.Item>
            <Form.Item
              name="longitude"
              label="经度（-180到180）"
              rules={[{ required: true, message: "请填写经度" }]}
            >
              <Input type="number" min={-180} max={180} step="any" />
            </Form.Item>
          </div>
          <Form.Item name="active" label="使用状态">
            <Select
              options={[
                { value: true, label: "可选用" },
                { value: false, label: "停用" },
              ]}
            />
          </Form.Item>
        </Form>
        {actionError && <Alert type="error" title={actionError} />}
      </Modal>
      <Modal
        open={!!detail}
        title={
          detail?.kind === "team"
            ? detail.value.title
            : detail?.kind === "activity"
              ? detail.value.title
              : detail?.kind === "proposal"
                ? "小队资料提议"
                : "操作详情"
        }
        width={780}
        footer={<Button onClick={() => setDetail(undefined)}>关闭</Button>}
        onCancel={() => setDetail(undefined)}
      >
        {detail?.kind === "team" && (
          <>
            <Descriptions
              column={1}
              bordered
              items={[
                {
                  key: "cycle",
                  label: "见面周期",
                  children: cycleLabel(detail.value.cycle),
                },
                { key: "time", label: "开始时间", children: detail.value.time },
                { key: "place", label: "地点", children: detail.value.place },
                {
                  key: "intro",
                  label: "介绍",
                  children: detail.value.description,
                },
                {
                  key: "creator",
                  label: "最初发起人",
                  children: name(detail.value.creatorId || ""),
                },
              ]}
            />
            <h3>成员与编辑资格</h3>
            <Table
              rowKey="id"
              size="small"
              dataSource={Object.entries(detail.value.members).map(
                ([id, joinedAt]) => ({ id, joinedAt }),
              )}
              columns={[
                { title: "成员", render: (_, m) => name(m.id) },
                { title: "加入时间", render: (_, m) => stamp(m.joinedAt) },
                {
                  title: "编辑资格",
                  render: (_, m) =>
                    Date.parse(data.now) - Date.parse(m.joinedAt) >=
                    7 * 86400000
                      ? "已满一周"
                      : "尚未满一周",
                },
              ]}
              pagination={{ pageSize: 6 }}
            />
          </>
        )}
        {detail?.kind === "activity" && (
          <>
            <Descriptions
              column={1}
              bordered
              items={[
                {
                  key: "host",
                  label: "发起人",
                  children: name(detail.value.hostId),
                },
                {
                  key: "start",
                  label: "开始时间",
                  children: `${detail.value.date} ${detail.value.time}`,
                },
                {
                  key: "duration",
                  label: "预计时长",
                  children: detail.value.durationHours
                    ? `${detail.value.durationHours}小时`
                    : "未填写",
                },
                {
                  key: "place",
                  label: "集合地点",
                  children: detail.value.place,
                },
                {
                  key: "destination",
                  label: "目的地",
                  children: detail.value.destination || "原地活动",
                },
                {
                  key: "status",
                  label: "活动状态",
                  children: statusLabel(detail.value, data.now),
                },
              ]}
            />
            <h3>报名与到场记录</h3>
            <Table
              rowKey="id"
              size="small"
              dataSource={Object.entries(detail.value.registrations).map(
                ([id, r]) => ({ id, ...r }),
              )}
              columns={[
                { title: "居民", render: (_, r) => name(r.id) },
                {
                  title: "集合点",
                  render: (_, r) =>
                    r.meeting === "origin" ? "出发点" : "目的地",
                },
                { title: "到场", render: (_, r) => attendance[r.attendance] },
              ]}
              pagination={{ pageSize: 6 }}
            />
          </>
        )}
        {detail?.kind === "proposal" && (
          <>
            <p>
              {name(detail.value.author)}提议 ·{" "}
              {statusNames[detail.value.status]}
            </p>
            <Descriptions
              column={1}
              bordered
              items={Object.entries(detail.value.after).map(([key, value]) => ({
                key,
                label: fieldNames[key],
                children: (
                  <>
                    <del>
                      {changeValue(
                        key,
                        detail.value.before[
                          key as keyof typeof detail.value.before
                        ],
                      )}
                    </del>
                    <p>新的安排：{changeValue(key, value)}</p>
                  </>
                ),
              }))}
            />
            <p>
              提议时共{detail.value.total}位成员，赞同或不赞同先达到
              {detail.value.threshold}票的一方决定结果。
            </p>
          </>
        )}
        {detail?.kind === "audit" && (
          <Descriptions
            column={1}
            bordered
            items={[
              {
                key: "time",
                label: "发生时间",
                children: stamp(detail.value.createdAt),
              },
              {
                key: "action",
                label: "操作",
                children: actions[detail.value.action] || detail.value.action,
              },
              ...Object.entries(detail.value.detail).map(([key, value]) => ({
                key,
                label:
                  (
                    {
                      reason: "处理原因",
                      response: "回复",
                      name: "地点名称",
                      city: "城市",
                      latitude: "纬度",
                      longitude: "经度",
                      hidden: "暂停展示",
                      disabled: "暂停账号",
                      result: "结果",
                      active: "可选用",
                    } as Record<string, string>
                  )[key] || key,
                children: String(value),
              })),
            ]}
          />
        )}
      </Modal>
    </Layout>
  );
}

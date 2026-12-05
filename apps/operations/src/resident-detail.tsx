import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Form,
  Input,
  Modal,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
} from "antd";
import { api } from "./api";

type Details = {
  user: {
    id: string;
    name: string;
    phoneMasked: string | null;
    isDemo: boolean;
    disabled: boolean;
    createdAt: string;
    authVersion: number;
  };
  activities: {
    id: string;
    title: string;
    date: string;
    time: string;
    place: string;
    status: string;
    role: string;
    attendance: string | null;
  }[];
  teams: {
    id: string;
    title: string;
    place: string;
    cycle: string;
    nextDate: string | null;
    time: string;
    joinedAt: string;
    hidden: boolean;
  }[];
};
const stamp = (value: string) =>
  new Date(value).toLocaleString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour12: false,
  });
const attendance: Record<string, string> = {
  present: "已到场",
  absent: "未到场",
  pending: "待核对",
  unavailable: "已告知来不了",
};
const status: Record<string, string> = {
  open: "已安排",
  ended: "已结束",
  cancelled: "已取消",
  "not-held": "未举行",
};
export default function ResidentDetail({
  id,
  close,
  onUpdated,
}: {
  id: string;
  close: () => void;
  onUpdated: () => void;
}) {
  const [data, setData] = useState<Details>(),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [phone, setPhone] = useState<string | null>(null),
    [revealing, setRevealing] = useState(false);
  const [editing, setEditing] = useState(false),
    [saving, setSaving] = useState(false),
    [changeError, setChangeError] = useState("");
  const [confirmation, setConfirmation] = useState<{
    phone: string;
    reason: string;
  }>();
  const [form] = Form.useForm<{ phone: string; reason: string }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setData(undefined);
    setError("");
    setPhone(null);
    api<Details>(`/residents/${id}`)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  async function reveal() {
    if (phone) {
      setPhone(null);
      return;
    }
    setRevealing(true);
    setError("");
    try {
      setPhone(
        (await api<{ phone: string | null }>(`/residents/${id}/phone`)).phone,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRevealing(false);
    }
  }
  async function save() {
    if (!data || !confirmation || saving) return;
    setSaving(true);
    setChangeError("");
    try {
      await api(
        `/residents/${id}/phone`,
        { ...confirmation, expectedAuthVersion: data.user.authVersion },
        "PATCH",
      );
      setConfirmation(undefined);
      setEditing(false);
      form.resetFields();
      setPhone(null);
      setMessage("手机号已更新，居民可使用新手机号登录。");
      setAttempt((n) => n + 1);
      onUpdated();
    } catch (e) {
      setChangeError((e as Error).message);
      setConfirmation(undefined);
    } finally {
      setSaving(false);
    }
  }
  const u = data?.user;
  return (
    <Drawer
      open
      title={u ? `${u.name} · 居民详情` : "居民详情"}
      size={1080}
      onClose={() => !saving && close()}
      mask={{ closable: !saving }}
      keyboard={!saving}
    >
      <div className="resident-detail">
        {error && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              <Button onClick={() => setAttempt((n) => n + 1)}>重新加载</Button>
            }
          />
        )}
        {message && <Alert type="success" showIcon title={message} />}
        {!data && !error && <Spin description="正在加载居民详情" />}
        {data && u && (
          <>
            <Descriptions
              bordered
              column={2}
              items={[
                { key: "name", label: "昵称", children: u.name },
                {
                  key: "status",
                  label: "账号状态",
                  children: (
                    <Space>
                      <Tag color={u.disabled ? "red" : "green"}>
                        {u.disabled ? "已暂停" : "正常"}
                      </Tag>
                      {u.isDemo && <Tag>演示账户</Tag>}
                    </Space>
                  ),
                },
                { key: "id", label: "用户编号", children: u.id, span: 2 },
                {
                  key: "phone",
                  label: "绑定手机号",
                  span: 2,
                  children: (
                    <Space wrap>
                      {u.phoneMasked ? (
                        <Button
                          type="link"
                          loading={revealing}
                          onClick={() => void reveal()}
                          aria-label={
                            phone ? "隐藏完整手机号" : "显示完整手机号"
                          }
                        >
                          {phone || u.phoneMasked}
                        </Button>
                      ) : (
                        "未绑定"
                      )}
                      {u.phoneMasked && (
                        <span className="muted">
                          {phone ? "点击号码隐藏" : "点击号码查看"}
                        </span>
                      )}
                      {!u.isDemo && (
                        <Button
                          onClick={() => {
                            setEditing(true);
                            setChangeError("");
                          }}
                        >
                          更改绑定手机号
                        </Button>
                      )}
                    </Space>
                  ),
                },
                {
                  key: "created",
                  label: "加入时间",
                  children: stamp(u.createdAt),
                  span: 2,
                },
              ]}
            />
            {u.isDemo && (
              <Alert
                type="info"
                title="演示账户供公开体验使用，不能绑定私人手机号。"
              />
            )}
            {editing && (
              <section
                className="resident-phone-form"
                aria-label="更改绑定手机号"
              >
                <h3>更改绑定手机号</h3>
                <p className="muted">
                  请先核实居民身份和新号码。保存后，原有登录会退出，活动和小队记录保留。
                </p>
                <Form
                  form={form}
                  layout="vertical"
                  onFinish={(values) => {
                    setChangeError("");
                    setConfirmation(values);
                  }}
                >
                  <Form.Item
                    name="phone"
                    label="新手机号"
                    rules={[
                      { required: true, message: "请填写新手机号" },
                      { pattern: /^1[3-9]\d{9}$/, message: "请填写11位手机号" },
                    ]}
                  >
                    <Input inputMode="tel" autoComplete="off" maxLength={11} />
                  </Form.Item>
                  <Form.Item
                    name="reason"
                    label="更改原因"
                    rules={[
                      {
                        required: true,
                        whitespace: true,
                        min: 2,
                        max: 200,
                        message: "请填写2至200字的更改原因",
                      },
                    ]}
                  >
                    <Input.TextArea rows={2} maxLength={200} showCount />
                  </Form.Item>
                  {changeError && (
                    <Alert type="error" title={changeError} showIcon />
                  )}
                  <Space>
                    <Button type="primary" htmlType="submit" loading={saving}>
                      保存手机号
                    </Button>
                    <Button
                      disabled={saving}
                      onClick={() => {
                        setEditing(false);
                        form.resetFields();
                      }}
                    >
                      取消
                    </Button>
                  </Space>
                </Form>
              </section>
            )}
            <Tabs
              items={[
                {
                  key: "activities",
                  label: `活动记录（${data.activities.length}）`,
                  children: (
                    <Table
                      rowKey="id"
                      size="small"
                      dataSource={data.activities}
                      pagination={{
                        pageSize: 10,
                        showSizeChanger: false,
                        hideOnSinglePage: true,
                      }}
                      scroll={{ x: 700 }}
                      columns={[
                        { title: "活动", dataIndex: "title" },
                        {
                          title: "身份",
                          render: (_, r) => (
                            <Tag color={r.role === "host" ? "blue" : undefined}>
                              {r.role === "host" ? "发起人" : "参与者"}
                            </Tag>
                          ),
                        },
                        {
                          title: "开始时间",
                          render: (_, r) => `${r.date} ${r.time}`,
                        },
                        { title: "地点", dataIndex: "place" },
                        {
                          title: "状态",
                          render: (_, r) => status[r.status] || r.status,
                        },
                        {
                          title: "到场情况",
                          render: (_, r) =>
                            r.attendance
                              ? attendance[r.attendance] || r.attendance
                              : "—",
                        },
                      ]}
                    />
                  ),
                },
                {
                  key: "teams",
                  label: `加入的小队（${data.teams.length}）`,
                  children: (
                    <Table
                      rowKey="id"
                      size="small"
                      dataSource={data.teams}
                      pagination={{
                        pageSize: 10,
                        showSizeChanger: false,
                        hideOnSinglePage: true,
                      }}
                      scroll={{ x: 700 }}
                      columns={[
                        {
                          title: "小队",
                          render: (_, r) => (
                            <>
                              {r.title}
                              {r.hidden && <Tag>暂停展示</Tag>}
                            </>
                          ),
                        },
                        {
                          title: "下次安排",
                          render: (_, r) =>
                            r.nextDate ? `${r.nextDate} ${r.time}` : "暂无安排",
                        },
                        { title: "周期", dataIndex: "cycle" },
                        { title: "地点", dataIndex: "place" },
                        {
                          title: "加入时间",
                          render: (_, r) => stamp(r.joinedAt),
                        },
                      ]}
                    />
                  ),
                },
              ]}
            />
          </>
        )}
      </div>
      <Modal
        open={!!confirmation}
        title="确认更改绑定手机号"
        okText="确认更改"
        cancelText="返回检查"
        confirmLoading={saving}
        closable={!saving}
        mask={{ closable: !saving }}
        keyboard={!saving}
        cancelButtonProps={{ disabled: saving }}
        onCancel={() => !saving && setConfirmation(undefined)}
        onOk={() => void save()}
      >
        <p>
          将「{u?.name}」的手机号改为 <strong>{confirmation?.phone}</strong>。
        </p>
        <p>更改原因：{confirmation?.reason}</p>
        <p>更改后需使用新手机号重新登录。</p>
      </Modal>
    </Drawer>
  );
}

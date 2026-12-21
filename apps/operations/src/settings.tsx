import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, Switch } from "antd";
import { api } from "./api";
import AiSettings from "./ai-settings";
type Settings = {
  appName: string;
  amapConfigured: boolean;
  amapKey?: string;
  registrationEnabled: boolean;
  demoLoginEnabled: boolean;
  smsEnabled: boolean;
  signName: string;
  loginTemplate: "100001";
  bindTemplate: "100002";
  credentialsConfigured: boolean;
  accessKeyId?: string;
  accessKeySecret?: string;
};
export default function SystemSettings() {
  const [form] = Form.useForm<Settings>();
  const [data, setData] = useState<Settings>(),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [busy, setBusy] = useState(false);
  async function load() {
    setError("");
    try {
      const value = await api<Settings>("/settings");
      setData(value);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="system-settings">
      <nav className="settings-section-nav" aria-label="系统配置分区">
        <a href="#system-settings-form">基础、短信与地图</a>
        <a href="#ai-settings">AI 线路配置</a>
      </nav>
      {error && (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            !data && <Button onClick={() => void load()}>重新加载</Button>
          }
        />
      )}
      {saved && <Alert type="success" showIcon title="系统配置已保存" />}
      {data && (
        <Form
          id="system-settings-form"
          className="settings-form"
          form={form}
          initialValues={{
            ...data,
            accessKeyId: "",
            accessKeySecret: "",
            amapKey: "",
          }}
          layout="vertical"
          disabled={busy}
          onValuesChange={() => setSaved(false)}
          onFinish={async (values) => {
            setBusy(true);
            setError("");
            setSaved(false);
            try {
              const result = await api<Settings>("/settings", values, "PATCH");
              setData(result);
              form.setFieldsValue({
                accessKeyId: "",
                accessKeySecret: "",
                amapKey: "",
              });
              setSaved(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Card title="基础设置" className="settings-basic">
            <Form.Item
              name="appName"
              label="应用名称"
              rules={[
                {
                  required: true,
                  whitespace: true,
                  max: 8,
                  message: "请填写 1–8 个字的应用名称",
                },
              ]}
            >
              <Input maxLength={8} />
            </Form.Item>
            <Form.Item
              name="registrationEnabled"
              label="允许新用户注册"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Form.Item
              name="demoLoginEnabled"
              label="演示快捷登录"
              valuePropName="checked"
              extra="在登录页显示演示账号，任何人均可使用。"
            >
              <Switch />
            </Form.Item>
          </Card>
          <Card title="阿里云短信认证" className="settings-sms">
            <Form.Item
              name="smsEnabled"
              label="启用短信认证"
              valuePropName="checked"
            >
              <Switch />
            </Form.Item>
            <Alert
              type="info"
              showIcon
              title={
                data.credentialsConfigured
                  ? "凭据已加密保存；两项都留空可保留原凭据。"
                  : "请填写具备发送、核验验证码权限的阿里云 RAM 凭据。"
              }
              style={{ marginBottom: 20 }}
            />
            <div className="settings-fields">
              <Form.Item name="accessKeyId" label="AccessKey ID">
                <Input.Password
                  autoComplete="off"
                  placeholder={
                    data.credentialsConfigured
                      ? "已配置，填写以替换"
                      : "请输入 AccessKey ID"
                  }
                />
              </Form.Item>
              <Form.Item name="accessKeySecret" label="AccessKey Secret">
                <Input.Password
                  autoComplete="new-password"
                  placeholder={
                    data.credentialsConfigured
                      ? "已配置，填写以替换"
                      : "请输入 AccessKey Secret"
                  }
                />
              </Form.Item>
              <Form.Item
                className="settings-field-wide"
                name="signName"
                label="短信签名"
                rules={[{ required: true, whitespace: true }]}
                extra="使用号码认证服务赠送的签名，如“恒创联众”。"
              >
                <Input maxLength={50} />
              </Form.Item>
              <Form.Item name="loginTemplate" label="登录/注册模板">
                <Input readOnly />
              </Form.Item>
              <Form.Item name="bindTemplate" label="修改绑定手机号模板">
                <Input readOnly />
              </Form.Item>
            </div>
            <p className="settings-help">
              验证码由阿里云生成并核验，有效期 5 分钟，发送间隔 60
              秒。测试阶段仅可向控制台已授权的手机号发送。
            </p>
          </Card>
          <Card title="高德地图" className="settings-map">
            <Alert
              type="info"
              showIcon
              title={
                data.amapConfigured
                  ? "Key 已加密保存，留空可保留。"
                  : "请填写高德开放平台的 Web 服务 Key。"
              }
              style={{ marginBottom: 20 }}
            />
            <Form.Item
              name="amapKey"
              label="Web 服务 Key"
              extra="用于地点搜索、行政区域查询、IP 定位、坐标转换及逆地理编码。请在高德控制台开通对应服务。"
            >
              <Input.Password
                autoComplete="new-password"
                placeholder={
                  data.amapConfigured
                    ? "已配置，填写以替换"
                    : "请输入 Web 服务 Key"
                }
              />
            </Form.Item>
          </Card>
          <div className="settings-actions">
            <Button type="primary" htmlType="submit" loading={busy}>
              保存系统配置
            </Button>
          </div>
        </Form>
      )}
      <AiSettings />
    </div>
  );
}

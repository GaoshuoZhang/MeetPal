import { useState } from "react";
import { Alert, Button, Card, Form, Input } from "antd";
import { api } from "./api";
export default function Login({ done }: { done: () => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <main className="login">
      <div className="login-story">
        <div className="brand-mark">来</div>
        <span>MEETPAL / 老友来</span>
        <h1>
          让每一次见面，
          <br />
          都有照应。
        </h1>
        <p>社区运营工作台</p>
      </div>
      <Card className="login-card">
        <h2>管理员登录</h2>
        <p className="muted">使用管理员账号进入运营后台。</p>
        <Form
          layout="vertical"
          onFinish={async (values) => {
            setBusy(true);
            setError("");
            try {
              await api("/auth/login", values);
              done();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Form.Item
            name="username"
            label="用户名"
            rules={[{ required: true, message: "请输入管理员用户名" }]}
          >
            <Input autoComplete="username" size="large" maxLength={64} />
          </Form.Item>
          <Form.Item
            name="password"
            label="密码"
            rules={[{ required: true, message: "请输入密码" }]}
          >
            <Input.Password
              autoComplete="current-password"
              size="large"
              maxLength={128}
            />
          </Form.Item>
          {error && <Alert type="error" title={error} showIcon />}
          <Button
            block
            type="primary"
            size="large"
            htmlType="submit"
            loading={busy}
          >
            登录工作台
          </Button>
        </Form>
      </Card>
    </main>
  );
}

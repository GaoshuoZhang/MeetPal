import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, Switch, Tag } from "antd";
import type { AiAdminSettings, AiLineKind, AiSettingsInput } from "@meetpal/domain";
import { api } from "./api";

const lines = [
  { kind: "chat", title: "对话理解", description: "理解居民表达、提取邀约要素，并支持连续追问。", model: "例如：gpt-4.1-mini" },
  { kind: "transcription", title: "语音识别", description: "将居民录音转为文字。未启用时使用浏览器支持的语音识别。", model: "例如：whisper-1" },
  { kind: "speech", title: "语音合成", description: "播报追问和邀约核对内容。未启用时使用浏览器支持的语音播报。", model: "例如：tts-1" },
] as const;

function editable(settings: AiAdminSettings): AiSettingsInput {
  const line = (kind: AiLineKind) => {
    const { keyConfigured: _configured, ...value } = settings[kind];
    return { ...value, apiKey: "" };
  };
  return { chat: line("chat"), transcription: line("transcription"), speech: line("speech") };
}

export default function AiSettings() {
  const [form] = Form.useForm<AiSettingsInput>();
  const [data, setData] = useState<AiAdminSettings>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState<AiLineKind>();
  const [tested, setTested] = useState<Partial<Record<AiLineKind, string>>>({});
  async function load() {
    try {
      setError("");
      const settings = await api<AiAdminSettings>("/ai/settings");
      setData(settings);
      form.setFieldsValue(editable(settings));
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { void load(); }, []);
  async function save(values: AiSettingsInput) {
    setBusy(true); setError(""); setSaved(false); setTested({});
    try {
      const result = await api<AiAdminSettings>("/ai/settings", values, "PATCH");
      setData(result); form.setFieldsValue(editable(result)); setSaved(true);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function test(kind: AiLineKind) {
    setTesting(kind); setError("");
    try {
      await api("/ai/test", { kind });
      setTested((old) => ({ ...old, [kind]: "测试通过" }));
    } catch (e) {
      setTested((old) => ({ ...old, [kind]: "测试失败" }));
      setError((e as Error).message);
    } finally { setTesting(undefined); }
  }
  return <Card title="AI 线路配置">
    <div className="ai-settings-content">
      <Alert type="info" showIcon title="启用对话理解线路后，居民端将提供语音发起邀约。"
        description="使用兼容 Chat Completions、Audio Transcriptions 或 Audio Speech 的接口基础地址（例如 https://api.openai.com/v1）。API Key 加密保存在服务端，留空保留原密钥。" />
      {error && <Alert type="error" showIcon title={error} action={!data && <Button onClick={() => void load()}>重新加载</Button>} />}
      {saved && <Alert type="success" showIcon title="AI 线路配置已保存，可测试已启用的线路。" />}
      <Form form={form} layout="vertical" disabled={busy || !!testing}
        style={{ display: data ? undefined : "none" }}
        initialValues={data ? editable(data) : undefined} onFinish={save} onValuesChange={() => setSaved(false)}>
        <div className="ai-line-grid">
          {lines.map(({ kind, title, description, model }) => <Card key={kind} size="small" title={title}
            extra={tested[kind] && <Tag color={tested[kind] === "测试通过" ? "success" : "error"}>{tested[kind]}</Tag>}>
            <p className="settings-help">{description}</p>
            <Form.Item name={[kind, "enabled"]} label="启用线路" valuePropName="checked"><Switch /></Form.Item>
            <Form.Item name={[kind, "baseUrl"]} label="API 基础地址">
              <Input placeholder="https://api.openai.com/v1" maxLength={500} />
            </Form.Item>
            <Form.Item name={[kind, "model"]} label="模型名称"><Input maxLength={150} placeholder={model} /></Form.Item>
            <Form.Item name={[kind, "apiKey"]} label="API Key">
              <Input.Password autoComplete="new-password" placeholder={data?.[kind].keyConfigured ? "已配置，留空保留" : "按服务商要求填写"} maxLength={2048} />
            </Form.Item>
            <Form.Item name={[kind, "voice"]} label="音色" hidden={kind !== "speech"}>
              <Input placeholder="例如：alloy" maxLength={80} />
            </Form.Item>
            <Button onClick={() => void test(kind)} loading={testing === kind} disabled={!data?.[kind].enabled}>测试已保存线路</Button>
          </Card>)}
        </div>
        <div className="settings-actions">
          <Button type="primary" htmlType="submit" loading={busy}>保存 AI 线路配置</Button>
        </div>
      </Form>
    </div>
  </Card>;
}

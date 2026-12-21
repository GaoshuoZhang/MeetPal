import { useEffect, useState } from "react";
import { Alert, Button, Card, Form, Input, Radio, Switch, Tag } from "antd";
import type { AiAdminSettings, AiLineKind, AiSettingsInput } from "@meetpal/domain";
import { api, ApiError } from "./api";

const lines = [
  { kind: "chat", title: "对话理解", description: "理解居民表达、提取邀约要素，并支持连续追问。", model: "例如：gpt-4.1-mini" },
  { kind: "transcription", title: "语音识别", description: "将录音转为文字，不能使用语音合成模型。火山 Agent Plan 请填写专属 WebSocket 地址、专属 API Key 和资源 ID volc.seedasr.sauc.duration。DeepSeek 请填写其 API 地址、密钥及任意非空模型名。未启用时依赖浏览器识别，部分手机可能不可用。", model: "例如：whisper-1 或 volc.seedasr.sauc.duration" },
  { kind: "speech", title: "语音合成", description: "播报追问和邀约核对内容。火山 Agent Plan 请填写其专属 HTTP 合成地址、专属 API Key、资源 ID seed-tts-2.0 和支持的音色。未启用时依赖浏览器朗读。", model: "例如：tts-1 或 seed-tts-2.0" },
] as const;

function editable(settings: AiAdminSettings): AiSettingsInput {
  const line = (kind: AiLineKind) => {
    const { keyConfigured: _configured, version: _version, ...value } = settings[kind];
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
  const [dirty, setDirty] = useState<Partial<Record<AiLineKind, boolean>>>({});
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<AiAdminSettings>();
  const [choices, setChoices] = useState<Partial<Record<AiLineKind, "local" | "server">>>({});
  async function inspectConflict() {
    setBusy(true); setError("");
    try { setLatest(await api<AiAdminSettings>("/ai/settings")); setChoices({}); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function applyConflict() {
    if (!data || !latest) return;
    const current = form.getFieldsValue(true);
    const server = editable(latest);
    const next = { ...server };
    const remaining: Partial<Record<AiLineKind, boolean>> = {};
    for (const { kind } of lines) {
      const changed = data[kind].version !== latest[kind].version;
      if (dirty[kind] && (!changed || choices[kind] === "local")) {
        next[kind] = current[kind]; remaining[kind] = true;
      }
    }
    form.setFieldsValue(next); setData(latest); setDirty(remaining); setTested({});
    setLatest(undefined); setConflict(false); setError("");
  }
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
      if (!data) throw new Error("配置尚未加载，请重新加载后再保存。");
      const versions = Object.fromEntries(lines.map(({ kind }) => [kind, data[kind].version]));
      const result = await api<AiAdminSettings>("/ai/settings", { ...values, versions }, "PATCH");
      setData(result); form.setFieldsValue(editable(result)); setDirty({}); setSaved(true);
    } catch (e) { setError((e as Error).message); if (e instanceof ApiError && e.status === 409) setConflict(true); }
    finally { setBusy(false); }
  }
  async function test(kind: AiLineKind) {
    setTesting(kind); setError("");
    try {
      await api("/ai/test", { kind, version: data?.[kind].version });
      setTested((old) => ({ ...old, [kind]: "测试通过" }));
    } catch (e) {
      setTested((old) => ({ ...old, [kind]: "测试失败" }));
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409) setConflict(true);
    } finally { setTesting(undefined); }
  }
  return <Card title="AI 线路配置" id="ai-settings">
    <div className="ai-settings-content">
      <Alert type="info" showIcon title="启用对话理解线路后，居民端将提供语音发起邀约。"
        description="识别和播报线路未启用时依赖居民手机浏览器，不保证微信内及所有设备可用。请配置并测试线路，再用手机验证。API Key 加密保存在服务端，留空保留原密钥。" />
      {error && <Alert type="error" showIcon title={error} action={!data && <Button onClick={() => void load()}>重新加载</Button>} />}
      {conflict && !latest && <Alert type="warning" showIcon title="配置已发生变化，当前输入仍保留。" action={<Button loading={busy} onClick={() => void inspectConflict()}>查看最新配置</Button>} />}
      {latest && data && <section aria-label="核对线路配置冲突">
        <Alert type="warning" showIcon title="请核对其他管理员的修改" description="当前输入仍保留。服务器密钥不会显示；选择保留您的修改且密钥留空时，同地址将保留服务器最新密钥。确认核对后仍需点击保存。" />
        {lines.filter(({ kind }) => data[kind].version !== latest[kind].version).map(({ kind, title }) => <div key={kind} className="settings-help">
          <strong>{title}：服务器配置已更新{dirty[kind] ? "，您也修改了此线路" : ""}</strong>
          <p>服务器：{latest[kind].enabled ? "已启用" : "未启用"}；地址 {latest[kind].baseUrl || "未填写"}；模型 {latest[kind].model || "未填写"}；音色 {latest[kind].voice || "未填写"}；密钥{latest[kind].keyConfigured ? "已配置" : "未配置"}。</p>
          {dirty[kind] && <Radio.Group aria-label={`${title}冲突处理`} value={choices[kind]} onChange={e => setChoices(old => ({ ...old, [kind]: e.target.value }))}>
            <Radio value="server">使用服务器配置</Radio><Radio value="local">保留我的修改</Radio>
          </Radio.Group>}
        </div>)}
        <Button type="primary" onClick={applyConflict} disabled={lines.some(({ kind }) => dirty[kind] && data[kind].version !== latest[kind].version && !choices[kind])}>确认核对并返回编辑</Button>
        <Button onClick={() => setLatest(undefined)}>返回当前输入</Button>
      </section>}
      {saved && <Alert type="success" showIcon title="AI 线路配置已保存，可测试已启用的线路。" />}
      <Form form={form} layout="vertical" disabled={busy || !!testing || !!latest || conflict}
        style={{ display: data ? undefined : "none" }}
        initialValues={data ? editable(data) : undefined} onFinish={save} onValuesChange={(changed) => {
          setSaved(false);
          for (const kind of Object.keys(changed) as AiLineKind[]) {
            setDirty(old => ({ ...old, [kind]: true }));
            setTested(old => { const next = { ...old }; delete next[kind]; return next; });
          }
        }}>
        <div className="ai-line-grid">
          {lines.map(({ kind, title, description, model }) => <Card key={kind} size="small" title={title}
            extra={<Tag color={dirty[kind] ? "warning" : tested[kind] === "测试通过" ? "success" : tested[kind] ? "error" : "default"}>
              {dirty[kind] ? "有未保存更改" : tested[kind] || (data?.[kind].enabled ? "已启用，未测试" : "未启用")}
            </Tag>}>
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
            {dirty[kind] && <p className="settings-help" role="status">配置已修改，请先保存，再测试新配置。</p>}
            <Button onClick={() => void test(kind)} loading={testing === kind} disabled={!!dirty[kind] || !data?.[kind].enabled}>测试已保存线路</Button>
          </Card>)}
        </div>
        <div className="settings-actions">
          <Button type="primary" htmlType="submit" loading={busy}>保存 AI 线路配置</Button>
        </div>
      </Form>
    </div>
  </Card>;
}

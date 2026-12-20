import type { Database, Feedback } from "@meetpal/domain";
export type Resident = {
  id: string;
  username: string;
  phoneMasked: string | null;
  isDemo: boolean;
  name: string;
  disabled: boolean;
  createdAt: string;
};
export type Ticket = {
  id: string;
  userId: string;
  activityId: string;
  data: Feedback;
  status: string;
  response?: string;
  createdAt: string;
};
export type Audit = {
  id: string;
  actorId: string;
  action: string;
  targetId: string;
  detail: Record<string, unknown>;
  createdAt: string;
};
export type State = Omit<Database, "feedback"> & {
  users: Resident[];
  feedback: Ticket[];
  audit: Audit[];
  names: Record<string, string>;
};
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1/ops${path}`, {
      method: method || (body === undefined ? "GET" : "POST"),
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-Meetpal-Request": "1" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(path.startsWith("/ai/") ? 45000 : 15000),
    });
  } catch {
    throw new ApiError("无法连接服务，请检查网络后重试。", 0);
  }
  const result = await response
    .json()
    .catch(() => ({ message: "暂时没能加载，请稍后再试。" }));
  if (!response.ok)
    throw new ApiError(
      result.error?.message || result.message || "操作失败",
      response.status,
    );
  return result;
}

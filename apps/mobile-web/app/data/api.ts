export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly details?: { fields?: string[] },
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  body?: unknown,
  options: { method?: string; idempotencyKey?: string; voiceDraftVersion?: string | null } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method || (body === undefined ? "GET" : "POST"),
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-Meetpal-Request": "1",
        ...(options.idempotencyKey
          ? { "Idempotency-Key": options.idempotencyKey }
          : {}),
        ...(options.voiceDraftVersion !== undefined
          ? { "X-Voice-Draft-Version": options.voiceDraftVersion ?? "none" }
          : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(path.startsWith("/geo/") || path.startsWith("/ai/") ? 45000 : 12000),
    });
  } catch {
    throw new ApiError("网络连接不畅，请检查网络后重试。", 0);
  }
  const data = await response
    .json()
    .catch(() => ({ message: "暂时没能打开，请稍后再试。" }));
  if (!response.ok)
    throw new ApiError(
      data.error?.message || data.message || "没能完成，请再试一次。",
      response.status,
      data.error?.code,
      data.error?.details,
    );
  return data as T;
}

import { request } from "./api";

export async function uploadVoice(blob: Blob, seconds: number) {
  const audio = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return (await request<{ voice: string }>("/voices", { audio, mime: blob.type.split(";")[0], seconds })).voice;
}

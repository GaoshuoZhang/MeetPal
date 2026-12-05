import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client";
import { locked } from "./repository";

export const settingsSchema = z
  .object({
    appName: z.string().trim().min(1).max(8),
    registrationEnabled: z.boolean(),
    demoLoginEnabled: z.boolean(),
    smsEnabled: z.boolean(),
    amapKey: z.string().trim().max(128).optional(),
    signName: z.string().trim().min(1).max(50),
    loginTemplate: z.literal("100001"),
    bindTemplate: z.literal("100002"),
    accessKeyId: z.string().trim().max(128).optional(),
    accessKeySecret: z.string().trim().max(256).optional(),
  })
  .strict();
const defaults = {
  appName: "老友来",
  registrationEnabled: true,
  demoLoginEnabled: process.env.NODE_ENV !== "production",
  smsEnabled: false,
  signName: "恒创联众",
  loginTemplate: "100001" as const,
  bindTemplate: "100002" as const,
};
function key() {
  const value = process.env.SYSTEM_CONFIG_KEY;
  if (!value || !/^[a-f0-9]{64}$/i.test(value))
    throw new ServiceUnavailableException("请先配置服务器的系统配置加密密钥。");
  return Buffer.from(value, "hex");
}
function seal(value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    data.toString("base64"),
  ].join(".");
}
function open(value: string) {
  const [iv, tag, data] = value.split(".").map((v) => Buffer.from(v, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString(
    "utf8",
  );
}
export async function settings(client: Pick<PrismaClient, "systemSetting">) {
  const row = await client.systemSetting.findUnique({
    where: { key: "system" },
  });
  return {
    ...defaults,
    ...((row?.value as Record<string, unknown>) || {}),
  } as typeof defaults & { credentials?: string; mapCredential?: string };
}
export async function publicSettings(client: PrismaClient) {
  const s = await settings(client);
  const demoAccounts = s.demoLoginEnabled
    ? await client.user.findMany({
        where: { isDemo: true, disabled: false, role: "resident" },
        select: { id: true, name: true },
        take: 2,
        orderBy: { id: "asc" },
      })
    : [];
  return {
    appName: s.appName,
    registrationEnabled: s.registrationEnabled,
    demoLoginEnabled: s.demoLoginEnabled,
    demoAccounts,
  };
}
export async function adminSettings(client: PrismaClient) {
  const { credentials, mapCredential, ...s } = await settings(client);
  return {
    ...s,
    credentialsConfigured: !!credentials,
    amapConfigured: !!mapCredential,
  };
}
export async function saveSettings(
  client: PrismaClient,
  raw: unknown,
  actorId: string,
) {
  const input = settingsSchema.parse(raw);
  const { accessKeyId, accessKeySecret, amapKey, ...rest } = input;
  if (!!accessKeyId !== !!accessKeySecret)
    throw new BadRequestException("请同时填写 AccessKey ID 和 Secret。");
  await locked(client, async (tx) => {
    const old = await settings(tx);
    const credentials =
      accessKeyId && accessKeySecret
        ? seal(JSON.stringify({ accessKeyId, accessKeySecret }))
        : old.credentials;
    if (rest.smsEnabled && !credentials)
      throw new BadRequestException("请先填写短信服务凭据。");
    const mapCredential = amapKey ? seal(amapKey) : old.mapCredential;
    const mapValues = mapCredential ? { mapCredential } : {};
    await tx.systemSetting.upsert({
      where: { key: "system" },
      create: {
        key: "system",
        value: {
          ...rest,
          ...mapValues,
          ...(credentials ? { credentials } : {}),
        },
      },
      update: {
        value: {
          ...rest,
          ...mapValues,
          ...(credentials ? { credentials } : {}),
        },
      },
    });
    await tx.audit.create({
      data: {
        actorId,
        action: "ops.settings",
        targetId: "system",
        detail: {
          ...rest,
          credentialsChanged: !!accessKeyId,
          mapCredentialChanged: !!amapKey,
        },
      },
    });
  });
  return adminSettings(client);
}
export async function smsSettings(client: PrismaClient) {
  const s = await settings(client);
  if (!s.smsEnabled || !s.credentials)
    throw new ServiceUnavailableException("短信服务暂未开通，请稍后再试。");
  const credentials = z
    .object({
      accessKeyId: z.string().min(1),
      accessKeySecret: z.string().min(1),
    })
    .parse(JSON.parse(open(s.credentials)));
  return { ...s, ...credentials };
}

export async function amapKey(client: PrismaClient) {
  const s = await settings(client);
  if (!s.mapCredential)
    throw new ServiceUnavailableException("地点搜索暂未开通，请稍后再试。");
  return open(s.mapCredential);
}

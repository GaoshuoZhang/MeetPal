import { locked } from "./repository";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { networkInterfaces } from "node:os";
import {
  ForbiddenException,
  UnauthorizedException,
  HttpException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import type { PrismaClient } from "./generated/prisma/client";

const derive = promisify(scrypt);
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = (await derive(password, salt, 64)) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password: string, stored: string | null) {
  if (!stored) return false;
  const [salt, expected] = stored.split(":");
  const actual = (await derive(password, salt, 64)) as Buffer;
  const hash = Buffer.from(expected, "hex");
  return hash.length === actual.length && timingSafeEqual(hash, actual);
}
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const cookieName = (admin: boolean) =>
  admin ? "meetpal_ops" : "meetpal_session";
export function sessionToken(req: Request, admin: boolean) {
  const value = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${cookieName(admin)}=`))
    ?.split("=")[1];
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : "";
}
export async function actor(
  client: PrismaClient,
  req: Request,
  admin = false,
  required = true,
) {
  const token = sessionToken(req, admin);
  const session = token
    ? await client.session.findUnique({
        where: { token },
        include: { user: true },
      })
    : null;
  const user =
    session && session.expiresAt > new Date() && !session.user.disabled
      ? session.user
      : null;
  if (!user) {
    if (required) throw new UnauthorizedException("请登录后继续。");
    return null;
  }
  if (user.role !== (admin ? "admin" : "resident"))
    throw new ForbiddenException("这个账号不能使用此功能。");
  return user;
}
export async function newSession(
  client: PrismaClient,
  res: Response,
  userId: string,
  admin: boolean,
  expectedAuthVersion?: number,
) {
  const token = randomBytes(32).toString("hex");
  const ttl = admin ? 8 * 3600 : 7 * 86400;
  await locked(client, async (tx) => {
    if (expectedAuthVersion !== undefined) {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.disabled || user.authVersion !== expectedAuthVersion)
        throw new UnauthorizedException("账号信息已变化，请重新登录。");
    }
    await tx.session.create({
      data: {
        token: digest(token),
        userId,
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    });
  });
  res.cookie(cookieName(admin), token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/v1",
    maxAge: ttl * 1000,
  });
}
export async function logout(
  client: PrismaClient,
  req: Request,
  res: Response,
  admin: boolean,
) {
  await client.session.deleteMany({
    where: { token: sessionToken(req, admin) },
  });
  res.clearCookie(cookieName(admin), { path: "/api/v1" });
  return { ok: true };
}
const attempts = new Map<string, { count: number; until: number }>();
export function rateLimit(key: string, max = 12) {
  const now = Date.now();
  for (const [k, v] of attempts) if (v.until < now) attempts.delete(k);
  const current = attempts.get(key) || { count: 0, until: now + 60_000 };
  current.count++;
  attempts.set(key, current);
  if (current.count > max)
    throw new HttpException("操作较频繁，请一分钟后再试。", 429);
}
export function requireSameOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const allowed = (
    process.env.APP_ORIGINS ||
    "http://127.0.0.1:4311,http://127.0.0.1:4312,http://127.0.0.1:4313,http://localhost:4311,http://localhost:4312"
  ).split(",");
  if (process.env.NODE_ENV !== "production" && !process.env.APP_ORIGINS) {
    // Only this machine's LAN addresses on the client dev port, not arbitrary origins.
    for (const item of Object.values(networkInterfaces()).flat()) {
      if (item?.family !== "IPv4" || item.internal) continue;
      const [a, b] = item.address.split(".").map(Number);
      if (
        a === 10 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      )
        allowed.push(`http://${item.address}:4311`);
    }
  }
  if (
    req.headers["x-meetpal-request"] !== "1" ||
    (req.headers.origin && !allowed.includes(req.headers.origin))
  )
    throw new ForbiddenException("请重新打开页面后再试。");
}

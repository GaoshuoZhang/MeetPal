// Test-only database helpers. Never expose these through an HTTP endpoint.
import { randomBytes, randomUUID, createHash } from "node:crypto";
import type { PrismaClient } from "../src/generated/prisma/client";
export async function sessionFixture(client: PrismaClient, userId: string) {
  const token = randomBytes(32).toString("hex");
  await client.session.create({
    data: {
      token: createHash("sha256").update(token).digest("hex"),
      userId,
      expiresAt: new Date(Date.now() + 3600_000),
    },
  });
  return `meetpal_session=${token}`;
}
export async function registrationFixture(client: PrismaClient) {
  const phone = `199${String(randomBytes(4).readUInt32BE() % 100000000).padStart(8, "0")}`;
  const ticket = randomBytes(32).toString("hex"),
    id = randomUUID();
  await client.smsChallenge.create({
    data: {
      id,
      phone,
      purpose: "login",
      scheme: "test",
      status: "verified",
      ticketHash: createHash("sha256").update(ticket).digest("hex"),
      expiresAt: new Date(Date.now() + 600_000),
    },
  });
  return { phone, ticket, id };
}

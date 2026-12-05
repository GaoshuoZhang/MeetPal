import Client, {
  SendSmsVerifyCodeRequest,
  CheckSmsVerifyCodeRequest,
} from "@alicloud/dypnsapi20170525";
import { $OpenApiUtil } from "@alicloud/openapi-core";
import { RuntimeOptions } from "@darabonba/typescript";
import { HttpException, ServiceUnavailableException } from "@nestjs/common";
import type { PrismaClient } from "./generated/prisma/client";
import { smsSettings } from "./settings";

export interface SmsProvider {
  send(
    phone: string,
    scheme: string,
    id: string,
    purpose: string,
  ): Promise<void>;
  check(
    phone: string,
    scheme: string,
    id: string,
    code: string,
  ): Promise<boolean>;
}
const runtime = () =>
  new RuntimeOptions({
    connectTimeout: 3000,
    readTimeout: 5000,
    autoretry: false,
  });
export function smsPassed(
  body:
    | { code?: string; success?: boolean; model?: { verifyResult?: string } }
    | undefined,
) {
  return (
    body?.code === "OK" &&
    body.success === true &&
    body.model?.verifyResult === "PASS"
  );
}
function providerError(error: unknown): never {
  if (error instanceof HttpException) throw error;
  const code = (error as { code?: string })?.code;
  if (["FREQUENCY_FAIL", "BUSINESS_LIMIT_CONTROL"].includes(code || ""))
    throw new HttpException("发送次数较多，请稍后再试。", 429);
  throw new ServiceUnavailableException("短信暂时没能发出或核验，请稍后再试。");
}
export class AliyunSmsProvider implements SmsProvider {
  constructor(private client: PrismaClient) {}
  private async connection() {
    const s = await smsSettings(this.client);
    return {
      s,
      api: new Client(
        new $OpenApiUtil.Config({
          accessKeyId: s.accessKeyId,
          accessKeySecret: s.accessKeySecret,
          endpoint: "dypnsapi.aliyuncs.com",
          regionId: "cn-hangzhou",
        }),
      ),
    };
  }
  async send(phone: string, scheme: string, id: string, purpose: string) {
    const { s, api } = await this.connection();
    try {
      const { body } = await api.sendSmsVerifyCodeWithOptions(
        new SendSmsVerifyCodeRequest({
          phoneNumber: phone,
          countryCode: "86",
          schemeName: scheme,
          outId: id,
          signName: s.signName,
          templateCode: purpose === "bind" ? s.bindTemplate : s.loginTemplate,
          templateParam: JSON.stringify({ code: "##code##", min: "5" }),
          codeLength: 6,
          codeType: 1,
          validTime: 300,
          interval: 60,
          duplicatePolicy: 1,
          returnVerifyCode: false,
        }),
        runtime(),
      );
      if (body?.code !== "OK" || body.success !== true) providerError(body);
    } catch (e) {
      providerError(e);
    }
  }
  async check(phone: string, scheme: string, id: string, code: string) {
    const { api } = await this.connection();
    try {
      const { body } = await api.checkSmsVerifyCodeWithOptions(
        new CheckSmsVerifyCodeRequest({
          phoneNumber: phone,
          countryCode: "86",
          schemeName: scheme,
          outId: id,
          verifyCode: code,
        }),
        runtime(),
      );
      if (body?.code !== "OK" || body.success !== true) providerError(body);
      return smsPassed(body);
    } catch (e) {
      providerError(e);
    }
  }
}

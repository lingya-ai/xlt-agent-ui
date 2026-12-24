import { describe, expect, it, vi } from "vitest";

import {
  AdvisorTokenError,
  advisorTokenResponseSchema,
  createAdvisorAgentsClient,
  normalizeAdvisorApiBasePath,
  parseAdvisorChannelEndpoint,
  requestAdvisorToken,
  resolveAdvisorTokenEndpoint,
} from "../packages/registry/src/openapi/advisor";
import { createAdvisorTokenHandler } from "../packages/registry/src/openapi/presign.server";

describe("advisor-token-client 与服务端签票路由", () => {
  it("归一化 apiBasePath 并正确解析 baseUrl + channelId", () => {
    expect(resolveAdvisorTokenEndpoint("studio")).toBe("/api/studio/advisor/token");
    expect(resolveAdvisorTokenEndpoint("lingqu-console")).toBe(
      "/api/lingqu-console/advisor/token",
    );
    expect(
      normalizeAdvisorApiBasePath("/api/agents/channel/openapi/v1/ch-1/chat/"),
    ).toBe("/api/agents/channel/openapi/v1/ch-1");

    expect(
      parseAdvisorChannelEndpoint({
        baseUrl: "https://api.example.com/",
        channelId: "ch-explicit",
      }),
    ).toEqual({
      baseUrl: "https://api.example.com",
      channelId: "ch-explicit",
    });

    expect(
      parseAdvisorChannelEndpoint({
        apiBasePath: "/gw/api/agents/channel/openapi/v1/ch-rel/chat/",
        fallbackOrigin: "https://app.example.com",
      }),
    ).toEqual({
      baseUrl: "https://app.example.com/gw",
      channelId: "ch-rel",
    });

    expect(
      parseAdvisorChannelEndpoint({
        apiBasePath: "https://api.example.com/api/agents/channel/openapi/v1/ch-abs",
      }),
    ).toEqual({
      baseUrl: "https://api.example.com",
      channelId: "ch-abs",
    });

    expect(() =>
      parseAdvisorChannelEndpoint({ apiBasePath: "/invalid/path" }),
    ).toThrow(AdvisorTokenError);
  });

  it("createAdvisorAgentsClient 每次 SDK 请求实时申领新鲜一次性 X-OpenAPI-Token 且不缓存", async () => {
    let tokenSeq = 0;
    const seenTokens: string[] = [];
    const tokenRequests: Array<{ cache?: RequestCache; method?: string }> = [];

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/studio/advisor/token") {
          tokenRequests.push({ cache: init?.cache, method: init?.method });
          tokenSeq += 1;
          return new Response(
            JSON.stringify({
              enabled: true,
              visible: true,
              configured: true,
              channelId: "ch-1",
              token: `op1.fresh-${tokenSeq}`,
              expiresAt: "2026-12-25T00:10:00Z",
              apiBasePath: "/api/agents/channel/openapi/v1/ch-1",
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }

        const headers = new Headers(
          input instanceof Request ? input.headers : init?.headers,
        );
        seenTokens.push(headers.get("X-OpenAPI-Token") ?? "");
        return new Response(
          JSON.stringify({
            modelConfig: { defaultModel: null, modelKeyGroups: [] },
            supportAttachmentExt: [],
            maxAttachmentCount: 5,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    );

    const client = createAdvisorAgentsClient({
      apiBasePath: "/api/agents/channel/openapi/v1/ch-1/chat",
      tokenEndpoint: "/api/studio/advisor/token",
      fallbackOrigin: "https://app.example.com",
      fetchImpl: fetchMock,
    });

    await client.configuration.getAgentsConfig();
    await client.configuration.getAgentsConfig();

    expect(tokenRequests).toEqual([
      { cache: "no-store", method: "POST" },
      { cache: "no-store", method: "POST" },
    ]);
    expect(seenTokens).toEqual(["op1.fresh-1", "op1.fresh-2"]);
  });

  it("后端返回 visible: false 时拒绝请求并触发 onTokenUnavailable", async () => {
    const onTokenUnavailable = vi.fn();
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          enabled: true,
          visible: false,
          configured: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const client = createAdvisorAgentsClient({
      baseUrl: "https://api.example.com",
      channelId: "ch-1",
      tokenEndpoint: "/api/portal/advisor/token",
      fetchImpl: fetchMock,
      onTokenUnavailable,
    });

    await expect(client.configuration.getAgentsConfig()).rejects.toMatchObject({
      cause: expect.objectContaining({
        name: "ApiError",
        kind: "authentication",
      }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onTokenUnavailable).toHaveBeenCalledWith(
      expect.objectContaining({ visible: false, configured: false }),
    );
  });

  it("自动解包后端统一 RespMsg<T> 响应并在非 0 业务码时报错", async () => {
    const okFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 0,
          message: "ok",
          data: {
            enabled: true,
            visible: true,
            configured: true,
            productKey: "STUDIO",
            channelId: "ch-adv-1",
            token: "op1.envelope-token",
            expiresAt: "2026-12-25T12:00:00Z",
            apiBasePath: "/api/agents/channel/openapi/v1/ch-adv-1",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const parsed = await requestAdvisorToken({
      endpoint: "/api/studio/advisor/token",
      fetchImpl: okFetch,
    });
    expect(parsed.enabled).toBe(true);
    expect(parsed.token).toBe("op1.envelope-token");

    const errFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 40301,
          message: "无权访问内置顾问",
          data: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    await expect(
      requestAdvisorToken({
        endpoint: "/api/studio/advisor/token",
        fetchImpl: errFetch,
      }),
    ).rejects.toThrow("无权访问内置顾问");
  });

  it("createAdvisorTokenHandler 校验登录、可用性并签发符合 Schema 的引导响应", async () => {
    const presignFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          token: "op1.server-issued",
          expiresAt: "2026-12-25T12:10:00Z",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const unauthHandler = createAdvisorTokenHandler({
      baseUrl: "https://api.example.com",
      channelId: "ch-open",
      auth: { type: "hmac", accessKey: "ak", secretKey: "sk" },
      authenticate: async () => null,
      fetch: presignFetch,
    });
    const unauthRes = await unauthHandler(new Request("https://app.test/api/advisor/token", { method: "POST" }));
    expect(unauthRes.status).toBe(401);
    expect(presignFetch).not.toHaveBeenCalled();

    const disabledHandler = createAdvisorTokenHandler({
      baseUrl: "https://api.example.com",
      channelId: "ch-open",
      productKey: "demo",
      auth: { type: "hmac", accessKey: "ak", secretKey: "sk" },
      authenticate: async () => ({ id: "u-1" }),
      resolveAvailability: () => ({ enabled: false, visible: false, configured: false }),
      fetch: presignFetch,
    });
    const disabledRes = await disabledHandler(new Request("https://app.test/api/advisor/token", { method: "POST" }));
    expect(disabledRes.status).toBe(200);
    expect(advisorTokenResponseSchema.parse(await disabledRes.json())).toMatchObject({
      enabled: false,
      visible: false,
      configured: false,
      token: null,
    });
    expect(presignFetch).not.toHaveBeenCalled();

    const activeHandler = createAdvisorTokenHandler({
      baseUrl: "https://api.example.com",
      channelId: "ch-open",
      productKey: "demo",
      auth: { type: "hmac", accessKey: "ak", secretKey: "sk" },
      authenticate: async () => ({ id: "u-1" }),
      fetch: presignFetch,
    });
    const activeRes = await activeHandler(new Request("https://app.test/api/advisor/token", { method: "POST" }));
    expect(activeRes.status).toBe(200);
    expect(activeRes.headers.get("Cache-Control")).toBe("no-store");
    expect(advisorTokenResponseSchema.parse(await activeRes.json())).toEqual({
      enabled: true,
      visible: true,
      configured: true,
      productKey: "demo",
      channelId: "ch-open",
      baseUrl: "https://api.example.com",
      token: "op1.server-issued",
      expiresAt: "2026-12-25T12:10:00.000Z",
    });
    expect(presignFetch).toHaveBeenCalledTimes(1);
  });
});

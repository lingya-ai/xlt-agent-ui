import {AgentsClient, type AgentsClientOptions} from '@lingya-ai/agents-sdk';

type HmacAuth = Extract<AgentsClientOptions['auth'], {type:'hmac'}>;
export type AgentTokenHandlerOptions = Omit<AgentsClientOptions,'auth'> & {
 auth: Omit<HmacAuth,'externalUserId'>;
 /** 用户身份由接入方服务端认证产生，不接受浏览器传入的用户 ID */
 authenticate:(request:Request)=>Promise<{id:string}|null>;
};
/** 接入方业务令牌路由；签名和 /presign 请求均由服务端 SDK 执行 */
export function createAgentTokenHandler(options:AgentTokenHandlerOptions) {
 return async (request:Request):Promise<Response> => {
  const user=await options.authenticate(request);
  if(!user)return Response.json({message:'需要登录'},{status:401,headers:{'Cache-Control':'no-store'}});
  try {
   const client=new AgentsClient({baseUrl:options.baseUrl,channelId:options.channelId,fetch:options.fetch,auth:{...options.auth,externalUserId:user.id}});
   const token=await client.configuration.createOpenApiToken({signal:request.signal});
   return Response.json(token,{headers:{'Cache-Control':'no-store'}});
  } catch {
   return Response.json({message:'暂时无法获取渠道令牌'},{status:502,headers:{'Cache-Control':'no-store'}});
  }
 };
}

export type AdvisorTokenHandlerOptions = AgentTokenHandlerOptions & {
 /** 产品路由段标识，回传给前端作诊断元数据。 */
 productKey?: string;
 /** 可选动态开关与可见性检查（未开启、不可见或未配齐时不下发令牌）。 */
 resolveAvailability?: (request: Request, user: { id: string }) => Promise<{
  enabled: boolean;
  visible?: boolean;
  configured?: boolean;
 }> | {
  enabled: boolean;
  visible?: boolean;
  configured?: boolean;
 };
};

/** 嵌入式 AI 顾问同源引导与单次令牌签发路由；与 `advisorTokenResponseSchema` 契约完全对齐。 */
export function createAdvisorTokenHandler(options: AdvisorTokenHandlerOptions) {
 return async (request: Request): Promise<Response> => {
  const user = await options.authenticate(request);
  if (!user) {
   return Response.json({ message: '需要登录' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }
  const availability = options.resolveAvailability
   ? await options.resolveAvailability(request, user)
   : { enabled: true, visible: true, configured: true };
  const enabled = availability.enabled === true;
  const visible = availability.visible !== false;
  const configured = availability.configured !== false;
  if (!enabled || !visible || !configured) {
   return Response.json(
    {
     enabled,
     visible,
     configured,
     productKey: options.productKey ?? null,
     channelId: null,
     baseUrl: null,
     token: null,
     expiresAt: null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
   );
  }
  try {
   const client = new AgentsClient({
    baseUrl: options.baseUrl,
    channelId: options.channelId,
    fetch: options.fetch,
    auth: { ...options.auth, externalUserId: user.id },
   });
   const issued = await client.configuration.createOpenApiToken({ signal: request.signal });
   return Response.json(
    {
     enabled: true,
     visible: true,
     configured: true,
     productKey: options.productKey ?? null,
     channelId: options.channelId,
     baseUrl: options.baseUrl,
     token: issued.token,
     expiresAt: issued.expiresAt instanceof Date ? issued.expiresAt.toISOString() : String(issued.expiresAt),
    },
    { headers: { 'Cache-Control': 'no-store' } },
   );
  } catch {
   return Response.json({ message: '暂时无法获取顾问渠道令牌' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
 };
}

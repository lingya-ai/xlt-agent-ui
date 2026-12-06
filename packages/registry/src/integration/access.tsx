"use client";
import {createContext, useContext, type ReactNode} from "react";

/** 访问判定状态；与宿主 RBAC 的认证阶段一一对应。 */
export enum AccessStatus {
  Pending = "pending",
  Allowed = "allowed",
  Denied = "denied",
  Unauthenticated = "unauthenticated",
  Error = "error",
}

/** 登录用户资料；仅用于派生本地持久化身份，不参与授权判定。 */
export interface AccessProfile {
  tenantId?: string | null;
  platformUserId?: string | null;
  username?: string | null;
}

/** 宿主注入的访问上下文；没有 Provider 时为 null，组件退化为匿名作用域。 */
export interface AccessContextState {
  plane: string;
  status: AccessStatus;
  profile?: AccessProfile | null;
}

/** 仅用于宿主控制操作展示，不能替代服务端授权。 */
export interface AccessPolicy {
  allowed: boolean;
  reason?: string;
}

const AccessProfileContext = createContext<AccessContextState | null>(null);

/** 由宿主注入当前访问上下文；Registry 不维护身份来源。 */
export function AccessProfileProvider({value, children}: {value: AccessContextState | null; children: ReactNode}) {
  return <AccessProfileContext.Provider value={value}>{children}</AccessProfileContext.Provider>;
}

/** 读取宿主注入的访问上下文；未挂 Provider 时返回 null。 */
export function useAccessProfile(): AccessContextState | null {
  return useContext(AccessProfileContext);
}

/** 权限不足时解释原因；有权限时不渲染任何内容。 */
export function PermissionExplanation({decision, subject}: {decision: AccessPolicy; subject?: ReactNode}) {
  return decision.allowed ? null : <p role="status" className="text-sm text-muted-foreground">{decision.reason ?? subject}</p>;
}

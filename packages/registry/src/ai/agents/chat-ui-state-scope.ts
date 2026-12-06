"use client";

import { useEffect, useMemo } from "react";

import { AccessStatus } from "../../integration/access";
import {
  useAccessProfile,
  type AccessContextState,
} from "../../integration/access";

import {
  ensureChatUiStateIdentity,
  getAnonymousTabId,
} from "./chat-ui-state";

/** 从当前 AccessProvider 推导持久化身份；没有登录资料时返回 undefined。 */
export function resolveChatUiStateIdentity(
  access: AccessContextState | null,
): string | undefined {
  const profile = access?.profile;
  if (!access?.plane || !profile?.tenantId) return undefined;
  const userKey = profile.platformUserId ?? profile.username;
  if (userKey === undefined || userKey === null || userKey === "") {
    return undefined;
  }
  return `${access.plane}:${profile.tenantId}:${userKey}`;
}

/** 当前标签页的匿名身份；用于分享/回放等没有 AccessProvider 的入口。 */
export function useAnonymousTabId(): string {
  return getAnonymousTabId();
}

/**
 * 自动解析持久化身份：登录用户优先，否则退化为匿名标签页身份。
 *
 * 只依赖原始字段，避免 AccessContext 对象每次渲染换引用导致下游 effect 重跑。
 */
export function useChatUiStateIdentity(): string {
  const access = useAccessProfile();
  const plane = access?.plane;
  const tenantId = access?.profile?.tenantId;
  const platformUserId = access?.profile?.platformUserId;
  const username = access?.profile?.username;

  return useMemo(() => {
    const userKey = platformUserId ?? username;
    if (!plane || !tenantId || userKey === undefined || userKey === null || userKey === "") {
      return `anon:${getAnonymousTabId()}`;
    }
    return `${plane}:${tenantId}:${userKey}`;
  }, [plane, tenantId, platformUserId, username]);
}

/** 由身份和聊天入口组成稳定字符串作用域。 */
export function useChatUiStateScope(
  identity: string | undefined,
  surfaceKey: string,
): string | undefined {
  return useMemo(
    () => (identity && surfaceKey ? `${identity}:${surfaceKey}` : undefined),
    [identity, surfaceKey],
  );
}

/**
 * 在 AccessProvider 内监听身份变化。
 *
 * 只在认证通过时写身份标记；Pending / Error 期间不清任何快照，避免认证抖动误删。
 */
export function ChatUiStateIdentityGuard() {
  const access = useAccessProfile();
  const plane = access?.plane;
  const status = access?.status ?? AccessStatus.Pending;
  const identity = resolveChatUiStateIdentity(access);

  useEffect(() => {
    if (status !== AccessStatus.Allowed || !plane || !identity) return;
    ensureChatUiStateIdentity(plane, identity);
  }, [identity, plane, status]);

  return null;
}

import { headers } from "next/headers";

import { parseAppClient, type AppClient } from "./app-client";

/** 지금 요청의 User-Agent로 읽은 앱 여부 · 버전 — 서버 전용. AppClientHint와 isAppRequest가 같은 값을 쓴다. */
export async function readAppClient(): Promise<AppClient> {
  return parseAppClient((await headers()).get("user-agent"));
}

/**
 * OSS 앱에서 온 요청이 확실한지(`OSSApp/<버전>`) — 회원이 쓴 것을 서버 HTML에 실어도 되는지 가른다(#750).
 *
 * 화면 힌트(AppClientHint)는 모름을 앱처럼 다루지만 여기서는 앱이 아닌 것으로 본다. 모름에는 이 값을 싣기 전의 옛 앱뿐
 * 아니라 `curl` · 일부 검색 로봇처럼 `Safari/`가 없는 요청도 들어 있다. 옛 앱은 브라우저와 같아진다 — 회원 글 · 댓글은
 * 화면이 뜬 뒤 채워지고, 운영자 글에서는 알림 댓글을 맨 위에 올리지 않고 '○○의 다른 글'도 운영자 글만 보인다.
 */
export async function isAppRequest(): Promise<boolean> {
  return (await readAppClient()).surface === "app";
}

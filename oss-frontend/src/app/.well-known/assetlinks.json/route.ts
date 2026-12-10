import { NextResponse } from "next/server";

import { getAndroidAppCertFingerprints } from "@/config/env";

/**
 * Android Digital Asset Links (App Links 검증, #713)
 * - 안드로이드는 앱 설치 · 업데이트 때 `/.well-known/assetlinks.json`을 받아 https 링크를 앱으로 넘길지 검증한다.
 *   리다이렉트 없는 200 + `Content-Type: application/json`이어야 하고, 로그인 · 쿠키 없이 받을 수 있어야 한다.
 * - 어느 경로를 앱으로 넘길지는 이 파일이 아니라 앱 manifest가 정한다(jiu-jitsu-android#26).
 * - 서명 지문은 도메인마다 다르다(dev = debug 서명, 운영 = Play 앱 서명 키). 같은 빌드가 두 도메인에 올라가므로
 *   서버 env `ANDROID_APP_CERT_SHA256`을 요청 때 읽는다(force-dynamic). 값이 없으면 빈 배열 — 검증은 실패하고 링크는 브라우저로 열린다.
 */
export const dynamic = "force-dynamic";

const ANDROID_PACKAGE_NAME = "kr.bjj_oss";

function assetLinks() {
    return [
        {
            relation: ["delegate_permission/common.handle_all_urls"],
            target: {
                namespace: "android_app",
                package_name: ANDROID_PACKAGE_NAME,
                sha256_cert_fingerprints: getAndroidAppCertFingerprints(),
            },
        },
    ];
}

export async function GET() {
    return NextResponse.json(assetLinks(), {
        status: 200,
        // apple-app-site-association과 같이 charset 없이 정확히 application/json으로 내린다.
        headers: { "Content-Type": "application/json" },
    });
}

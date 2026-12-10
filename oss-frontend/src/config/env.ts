/**
 * Central place for environment access (server + public client values).
 *
 * Why this file exists:
 * - Avoids reading `process.env` everywhere.
 * - Gives one validation point when the app boots or a route is hit.
 * - Makes future env expansion predictable for the whole team.
 *
 * Note on client values: `NEXT_PUBLIC_*` reads must stay as literal
 * `process.env.NEXT_PUBLIC_X` expressions so the bundler can inline them at
 * build time. Keep those reads here (not scattered in feature code).
 */
type ServerEnv = {
  apiBaseUrl: string;
  apiTimeoutMs: number;
  /**
   * (dev 전용) 업스트림 API 요청/응답을 서버 터미널에 로깅할지 여부.
   * NODE_ENV가 production이면 어떤 경우에도 false → 운영 노출 원천 차단.
   */
  apiDebugLog: boolean;
};

type ImageKitClientEnv = {
  uploadUrl: string;
  publicKey: string;
};

let cachedEnv: ServerEnv | null = null;

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. Check your .env.development or .env.production file.`,
    );
  }

  return value;
}

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  cachedEnv = {
    apiBaseUrl: requireEnv(
      "INTERNAL_API_BASE_URL or API_BASE_URL",
      process.env.INTERNAL_API_BASE_URL ?? process.env.API_BASE_URL,
    ),
    apiTimeoutMs: parseNumber(process.env.API_TIMEOUT_MS, 10000),
    // 이중 게이트: production 빌드에서는 플래그 값과 무관하게 항상 꺼진다.
    apiDebugLog:
      process.env.NODE_ENV !== "production" &&
      process.env.API_DEBUG_LOG === "true",
  };

  return cachedEnv;
}

/**
 * Public ImageKit config for the browser-side upload flow.
 *
 * publicKey/uploadUrl are not secrets, so client exposure via `NEXT_PUBLIC_*`
 * is expected. Defaults point at the live 주짓수랩 ImageKit account so a
 * standalone build keeps working without extra injection; env can override.
 * The server signing route (/api/community/image/auth) must use the same account.
 */
export function getImageKitClientEnv(): ImageKitClientEnv {
  return {
    uploadUrl:
      process.env.NEXT_PUBLIC_IMAGEKIT_UPLOAD_URL ??
      "https://upload.imagekit.io/api/v1/files/upload",
    publicKey:
      process.env.NEXT_PUBLIC_IMAGEKIT_PUBLIC_KEY ??
      "public_mQk8MsljUr3YQ2KBYGqSJg3gYAc=",
  };
}

/**
 * (dev 전용) 로컬 개발 서버(next dev)에서 도는지 — 화면 확인용 예시 데이터 같은 개발 편의 분기에 쓴다.
 * production 빌드에서는 항상 false라 그 분기는 운영에서 동작하지 않는다.
 */
export function isDevelopmentRuntime(): boolean {
  return process.env.NODE_ENV === "development";
}

/** GA4 웹 측정 ID 형식(공개 값). */
const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]+$/;

/**
 * 앱 밖 브라우저의 GA 웹 태그 측정 ID(#579) — 서버 전용 env `GA_MEASUREMENT_ID`.
 *
 * WHY 서버 env인가: 같은 빌드가 dev · 운영에 올라가 `NEXT_PUBLIC_*`(빌드 때 박힘)로는 속성을 나눌 수 없다.
 * dev 배포는 dev 속성, 운영 배포는 운영 속성 값을 넣는다. 비어 있거나 형식이 아니면 null — 태그를 띄우지 않는다.
 * 요청 때 읽어야 하므로 정적 페이지가 아니라 `/api/analytics/config`가 부른다.
 */
export function getAnalyticsMeasurementId(): string | null {
  const value = process.env.GA_MEASUREMENT_ID?.trim();
  return value && GA_MEASUREMENT_ID_PATTERN.test(value) ? value : null;
}

/** 안드로이드 서명 인증서 SHA-256 지문 형식(`AA:BB:…`, 32바이트). */
const ANDROID_CERT_SHA256_PATTERN = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * Android App Links 검증 파일(`/.well-known/assetlinks.json`, #713)에 실을 서명 지문 — 서버 전용 env `ANDROID_APP_CERT_SHA256`.
 *
 * WHY 서버 env인가: 도메인마다 지문이 다르다(dev = debug 서명, 운영 = Play 앱 서명 키). 같은 빌드가 dev · 운영에 올라가
 * `NEXT_PUBLIC_*`로는 나눌 수 없다. 쉼표로 여러 개, 대문자로 맞추고 형식이 아닌 값 · 중복은 버린다. 없으면 빈 배열.
 */
export function getAndroidAppCertFingerprints(): string[] {
  const entries = (process.env.ANDROID_APP_CERT_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean);
  const values = entries.filter((value) => ANDROID_CERT_SHA256_PATTERN.test(value));

  // 버린 값이 있으면 서버 로그에 개수만 남긴다 — 빈 배열이 나가 앱 링크 검증이 실패할 때 원인을 찾을 수 있게.
  if (values.length < entries.length) {
    console.warn(
      `[env] ANDROID_APP_CERT_SHA256: ${entries.length - values.length}개 값이 AA:BB:… (SHA-256 32바이트) 형식이 아니라 assetlinks.json에서 뺐습니다.`,
    );
  }

  return [...new Set(values)];
}

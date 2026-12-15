/**
 * Shared building blocks for static text-only policy pages
 * (terms of service, privacy policy, marketing consent, etc.).
 *
 * Keeping these in one place avoids duplicating the same typography rules
 * across every policy document and makes the visual style consistent.
 */

import type { PolicyVersion } from "../domain/policy-versions";

/**
 * appBar: 앱 서브뷰로 열렸을 때만 위에 붙이는 뒤로 앱바(PolicySubviewAppBar). 설정 약관 웹뷰 ·
 * 브라우저에서는 넘기지 않아 지금 모양 그대로다.
 * version: 머리에 버전 · 공고일 · 시행일을 적는다(약관 · 정책 문서). 고객 지원 같은 안내 페이지는 넘기지 않는다.
 */
export function PolicyDocument({
  title,
  subtitle,
  version,
  appBar,
  children,
}: {
  title: string;
  subtitle?: string;
  version?: PolicyVersion;
  appBar?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      {appBar}
      <main className="app-wide-page min-h-screen bg-white px-6 py-12 text-zinc-900">
        <article className="mx-auto w-full max-w-3xl leading-7">
          <header className="border-b border-zinc-200 pb-6">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-3 text-sm text-zinc-600">{subtitle}</p>
            ) : null}
            {version ? (
              <ul className="mt-3 space-y-0.5 text-sm text-zinc-600">
                <li>버전: {version.version}</li>
                <li>공고일: {version.announcedOn}</li>
                <li>시행일: {version.effectiveOn}</li>
              </ul>
            ) : null}
          </header>
          <div className="space-y-10 pt-2">{children}</div>
        </article>
      </main>
    </>
  );
}

export function Lead({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-6 text-sm leading-7 text-zinc-700">{children}</p>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-zinc-700">
        {children}
      </div>
    </section>
  );
}

export function SubSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
      <div className="mt-2 space-y-2 text-sm leading-7 text-zinc-700">
        {children}
      </div>
    </div>
  );
}

export function OrderedList({ children }: { children: React.ReactNode }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 marker:text-zinc-500">
      {children}
    </ol>
  );
}

export function UnorderedList({ children }: { children: React.ReactNode }) {
  return (
    <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-zinc-400">
      {children}
    </ul>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <aside className="mt-4 rounded-lg border-l-4 border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-7 text-zinc-700">
      {children}
    </aside>
  );
}

/**
 * Simple two-or-more column table used in policy documents
 * (e.g. processing delegation list in the privacy policy).
 *
 * 640px 미만에서는 표 대신 행마다 카드(제목 = 첫 열 값, 본문 = "열 이름 / 값" 줄)로 보인다.
 * 폰 폭에서 4~6열 표는 한글 열이 한 글자 폭까지 줄어 세로로 쪼개지기 때문(#738).
 * 숨긴 쪽은 display none이라 화면 읽기 프로그램도 보이는 쪽만 읽는다.
 * 표 셀은 overflow-wrap: break-word를 쓴다. anywhere는 자동 표의 열 최소 폭을 다시 한 글자로
 * 낮춰 break-keep이 소용없어지기 때문이다(카드는 폭이 정해진 블록이라 anywhere).
 */
export function PolicyTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  return (
    <>
      <PolicyTableCards headers={headers} rows={rows} />
      <div className="mt-3 hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y border-zinc-300 bg-zinc-50 text-left">
              {headers.map((header) => (
                <th
                  key={header}
                  className="px-3 py-2 font-semibold break-keep wrap-break-word text-zinc-800"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className="border-b border-zinc-200 align-top text-zinc-700"
              >
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="px-3 py-2 leading-6 break-keep wrap-break-word"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** 640px 미만에서 쓰는 PolicyTable의 카드 모양. 빈 값(예: 운영정책 "예시"가 없는 행)은 줄을 그리지 않는다. */
function PolicyTableCards({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  const [, ...labels] = headers;
  return (
    <ul className="mt-3 space-y-2 text-sm sm:hidden">
      {rows.map((row, rowIndex) => {
        const [title, ...values] = row;
        return (
          <li
            key={rowIndex}
            className="rounded-lg border border-zinc-200 px-4 py-3"
          >
            <p className="leading-6 font-semibold break-keep wrap-anywhere text-zinc-900">
              {title}
            </p>
            <dl className="mt-2 space-y-1.5">
              {labels.map((label, labelIndex) => {
                const value = values[labelIndex];
                if (!value) return null;
                return (
                  <div key={label} className="flex gap-3">
                    <dt className="w-20 flex-none leading-6 break-keep text-zinc-500">
                      {label}
                    </dt>
                    <dd className="min-w-0 flex-1 leading-6 break-keep wrap-anywhere text-zinc-700">
                      {value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

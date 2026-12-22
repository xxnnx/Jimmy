import { useEffect, useMemo, useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

type GithubRelease = {
  id: number;
  tag_name: string;
  title: string;
  body: string;
  html_url: string;
  published_at: string;
  prerelease: boolean;
};

type NewsResponse = {
  current_version: string;
  releases: GithubRelease[];
};

type Block =
  | { kind: "heading"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "paragraph"; text: string };

const COLLAPSED_LIMIT = 6;
const VISIBLE_RELEASES = 2;

function JimmyWatermark() {
  return (
    <svg
      viewBox="0 0 180 170"
      className="fe-jimmy-watermark"
      aria-hidden="true"
    >

      {/* Туловище / плащ */}
      <path
        d="M46 156c4-32 22-48 44-48s40 16 44 48H46Z"
        fill="currentColor"
        fillOpacity="0.065"
      />

      {/* Голова в шлеме + глаза (вырез цветом фона) */}
      <path
        d="M64 68c0-16 11-26 26-26s26 10 26 26v12c0 12-10 21-26 21s-26-9-26-21V68Z"
        fill="currentColor"
        fillOpacity="0.095"
      />
      <rect x="78" y="62" width="6" height="11" rx="3" fill="var(--bg)" />
      <rect x="94" y="62" width="6" height="11" rx="3" fill="var(--bg)" />

    </svg>
  );
}

function ReleaseTeaser({ url }: { url: string }) {
  return (
    <div className="fe-release-teaser">
      <div className="fe-release-teaser-ghost" aria-hidden="true">
        <span className="fe-sk-line w-60" />
        <span className="fe-sk-line w-95" />
        <span className="fe-sk-line w-40" />
      </div>

      <button
        type="button"
        className="fe-release-teaser-link"
        onClick={() => openUrl(url)}
      >
        Ранние релизы на GitHub ↗
      </button>
    </div>
  );
}

/* Аватар автора релиза — фирменная звезда fairEye */
function AppAvatar() {
  return (
    <span className="fe-release-avatar" aria-hidden="true">
      <svg viewBox="12 12 96 96">
        <path
          d="M26 64c13-10 25-28 23-43 10 6 15 17 13 28 10-4 23-4 30 4-8 6-19 8-25 15 10 6 21 15 19 28-10-2-19-10-26-17-4 11-2 26-11 34-4-11-2-25 4-36-10 2-17 0-23-13z"
          fill="currentColor"
        />
        <circle cx="60" cy="64" r="10.5" fill="var(--bg)" />
        <circle cx="60" cy="64" r="4.2" fill="currentColor" />
      </svg>
    </span>
  );
}

/* ───────────── Утилиты ───────────── */

function formatReleaseDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function relativeDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat("ru", { numeric: "auto" });
  if (days < 1) return "сегодня";
  if (days < 30) return rtf.format(-days, "day");
  if (days < 365) return rtf.format(-Math.floor(days / 30), "month");
  return rtf.format(-Math.floor(days / 365), "year");
}

function normalizeTag(tag: string) {
  return tag.trim().replace(/^v/i, "");
}

function compareVersions(a: string, b: string) {
  const pa = normalizeTag(a).split(".").map((n) => parseInt(n, 10) || 0);
  const pb = normalizeTag(b).split(".").map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={idx} className="fe-release-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function parseBody(body: string): Block[] {
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("<!--"));

  return lines.map((line): Block => {
    if (/^#{1,3}\s+/.test(line)) {
      return { kind: "heading", text: line.replace(/^#{1,3}\s+/, "") };
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      return { kind: "bullet", text: line.slice(2).trim() };
    }
    return { kind: "paragraph", text: line };
  });
}

function ReleaseBody({
  body,
  defaultExpanded,
}: {
  body: string;
  defaultExpanded: boolean;
}) {
  const blocks = useMemo(() => parseBody(body), [body]);
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (blocks.length === 0) {
    return (
      <p className="fe-release-empty-body">Описание изменений не добавлено.</p>
    );
  }

  const hidden = Math.max(0, blocks.length - COLLAPSED_LIMIT);
  const visible = expanded ? blocks : blocks.slice(0, COLLAPSED_LIMIT);

  return (
    <div className="fe-release-notes">
      {visible.map((block, i) => {
        if (block.kind === "heading") {
          return (
            <h4 key={i} className="fe-release-subheading">
              {renderInline(block.text)}
            </h4>
          );
        }

        if (block.kind === "bullet") {
          return (
            <div key={i} className="fe-release-bullet">
              <span className="fe-release-bullet-dot" aria-hidden="true" />
              <span>{renderInline(block.text)}</span>
            </div>
          );
        }

        return (
          <p key={i} className="fe-release-paragraph">
            {renderInline(block.text)}
          </p>
        );
      })}

      {hidden > 0 && (
        <button
          type="button"
          className="fe-release-toggle"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? "Свернуть" : `Показать ещё ${hidden}`}
        </button>
      )}
    </div>
  );
}

function ReleaseCard({
  rel,
  index,
  isLatest,
  // isCurrent,
}: {
  rel: GithubRelease;
  index: number;
  isLatest: boolean;
  isCurrent: boolean;
}) {
  const when = relativeDate(rel.published_at);

  return (
    <article
      className={`fe-release-item ${isLatest ? "is-latest" : ""}`}
      style={{ "--i": index } as CSSProperties}
    >
      <AppAvatar />

      <div className="fe-release-main">
        <header className="fe-release-head">
          <span className="fe-release-author">Jimmy</span>

          {isLatest && <span className="fe-release-badge">Новое</span>}

          {rel.prerelease && (
            <span className="fe-release-pill">Pre-release</span>
          )}

          {rel.published_at && (
            <span
              className="fe-release-date"
              title={formatReleaseDate(rel.published_at)}
            >
              {when || formatReleaseDate(rel.published_at)}
            </span>
          )}
        </header>

        <div className="fe-release-thread">
          <h3 className="fe-release-title">{rel.title || rel.tag_name}</h3>

          <ReleaseBody body={rel.body} defaultExpanded={isLatest} />

          <button
            type="button"
            className="fe-release-gh-btn"
            onClick={() => openUrl(rel.html_url)}
          >
            Открыть на GitHub ↗
          </button>
        </div>
      </div>
    </article>
  );
}

function ReleaseSkeleton() {
  return (
    <div className="fe-release-feed" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="fe-release-item"
          style={{ "--i": i } as CSSProperties}
        >
          <span className="fe-release-avatar fe-sk" />
          <div className="fe-release-main">
            <div className="fe-release-head">
              <span className="fe-sk-line w-20" />
              <span className="fe-sk-line w-10" />
            </div>
            <div className="fe-release-thread">
              <span className="fe-sk-line w-60 tall" />
              <span className="fe-sk-line w-95" />
              <span className="fe-sk-line w-75" />
              <span className="fe-sk-line w-40" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function NewsSection() {
  const [data, setData] = useState<NewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadReleases() {
    setError("");
    try {
      setLoading(true);
      const res = await invoke<NewsResponse>("get_github_releases");
      setData(res);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReleases();
  }, []);

  const releases = data?.releases ?? [];
  const visibleReleases = releases.slice(0, VISIBLE_RELEASES);
  const latest = releases[0];
  const releasesUrl = latest?.html_url.replace(/\/tag\/.*$/, "");

  const installed = data?.current_version ?? "";

  const latestStable = releases.find((r) => !r.prerelease);
  const updateAvailable =
    !!installed &&
    !!latestStable &&
    compareVersions(latestStable.tag_name, installed) > 0;
  const upToDate =
    !!installed &&
    !!latestStable &&
    compareVersions(latestStable.tag_name, installed) <= 0;

  const jimmySpeech = loading
    ? "Заглядываю на GitHub за свежими обновлениями..."
    : error
      ? "Не получилось достучаться до GitHub. Проверь сеть и попробуй снова."
      : updateAvailable && latestStable
        ? `Вышла ${latestStable.tag_name}! Загляни в ленту справа — там всё, что нового.`
        : latest
          ? `Ты на свежей версии. Последний релиз — ${latest.tag_name}.`
          : "На GitHub пока нет опубликованных релизов. Как выйдет первый — я сразу расскажу!";

  return (
    <div className="fe-news">
      <div className="fe-news-layout">
        {/* Левая колонка: Джимми */}
        <aside className="fe-news-mascot-col">
          <JimmyWatermark />

          <span className="fe-jimmy-name">Джимми</span>
          <p className="fe-jimmy-text">{jimmySpeech}</p>

          {!loading && !error && (updateAvailable || upToDate) && (
            <span
              className={`fe-jimmy-status ${
                updateAvailable ? "is-update" : "is-ok"
              }`}
            >
              {upToDate && (
                <span className="fe-jimmy-status-dot" aria-hidden="true" />
              )}
              {updateAvailable ? "Доступно обновление" : "Версия актуальна"}
            </span>
          )}

          <div className="fe-jimmy-footer">
            <button
              type="button"
              className="fe-details-refresh-btn"
              onClick={loadReleases}
              disabled={loading}
            >
              <svg
                viewBox="0 0 16 16"
                className={`fe-details-refresh-icon ${
                  loading ? "is-spinning" : ""
                }`}
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.5v2.4h-2.4"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{loading ? "Загрузка..." : "Обновить"}</span>
            </button>
          </div>
        </aside>

        {/* Правая колонка: лента */}
        <div className="fe-news-feed-col">
          <div className="fe-home-stores-head">
            <h2>Лента обновлений</h2>
            {releases.length > 0 && (
              <span className="fe-home-count">{releases.length}</span>
            )}
          </div>

          {error && (
            <div className="fe-news-state-card">
              <p className="fe-home-error">{error}</p>
            </div>
          )}

          {loading && releases.length === 0 && !error && <ReleaseSkeleton />}

          {!loading && !error && releases.length === 0 && (
            <div className="fe-news-state-card">
              <p className="fe-home-empty">
                Пока нет опубликованных релизов на GitHub.
              </p>
            </div>
          )}

          {releases.length > 0 && (
            <div className="fe-release-feed">
              {visibleReleases.map((rel, idx) => (
                <ReleaseCard
                  key={rel.id}
                  rel={rel}
                  index={idx}
                  isLatest={idx === 0}
                  isCurrent={
                    !!installed &&
                    normalizeTag(rel.tag_name) === normalizeTag(installed)
                  }
                />
              ))}
              {releases.length > VISIBLE_RELEASES && releasesUrl && (
                <ReleaseTeaser url={releasesUrl} />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
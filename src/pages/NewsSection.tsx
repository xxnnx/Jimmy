import { useEffect, useState, type ReactNode } from "react";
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

function JimmyWatermark() {
  return (
    <svg
      viewBox="0 0 180 170"
      className="fe-jimmy-watermark"
      aria-hidden="true"
    >
      {/* Копьё */}
      <path
        d="M46 150 74 28"
        stroke="currentColor"
        strokeOpacity="0.1"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M77 14 81 30 74 27 67 29Z"
        fill="currentColor"
        fillOpacity="0.13"
      />

      {/* Гребень шлема */}
      <path
        d="M66 42C70 22 92 14 114 23c-6 8-7 14-5 21-14-3-29-3-43-2Z"
        fill="currentColor"
        fillOpacity="0.12"
      />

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

      {/* Фирменный звёздный щит fairEye */}
      <g transform="translate(96, 74) scale(0.56)">
        <path
          d="M26 64c13-10 25-28 23-43 10 6 15 17 13 28 10-4 23-4 30 4-8 6-19 8-25 15 10 6 21 15 19 28-10-2-19-10-26-17-4 11-2 26-11 34-4-11-2-25 4-36-10 2-17 0-23-13z"
          fill="currentColor"
          fillOpacity="0.14"
        />
        <circle cx="60" cy="64" r="10.5" fill="var(--bg)" />
        <circle cx="60" cy="64" r="4.2" fill="currentColor" fillOpacity="0.16" />
      </g>
    </svg>
  );
}

function formatReleaseDate(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function normalizeTag(tag: string) {
  return tag.trim().replace(/^v/i, "");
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

function ReleaseBody({ body }: { body: string }) {
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("<!--"));

  if (lines.length === 0) {
    return (
      <p className="fe-release-empty-body">Описание изменений не добавлено.</p>
    );
  }

  return (
    <div className="fe-release-notes">
      {lines.map((line, i) => {
        if (
          line.startsWith("### ") ||
          line.startsWith("## ") ||
          line.startsWith("# ")
        ) {
          const clean = line.replace(/^#{1,3}\s+/, "");
          return (
            <h4 key={i} className="fe-release-subheading">
              {renderInline(clean)}
            </h4>
          );
        }

        if (line.startsWith("- ") || line.startsWith("* ")) {
          const clean = line.slice(2).trim();
          return (
            <div key={i} className="fe-release-bullet">
              <span className="fe-release-bullet-dot" aria-hidden="true" />
              <span>{renderInline(clean)}</span>
            </div>
          );
        }

        return (
          <p key={i} className="fe-release-paragraph">
            {renderInline(line)}
          </p>
        );
      })}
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
  const latest = releases[0];

  const jimmySpeech = loading
    ? "Заглядываю на GitHub за свежими обновлениями..."
    : error
      ? "Не получилось достучаться до GitHub. Проверь сеть и попробуй снова."
      : latest
        ? `Свежий релиз — ${latest.tag_name}! Листай ленту справа, чтобы посмотреть, что нового.`
        : "На GitHub пока нет опубликованных релизов. Как выйдет первый — я сразу расскажу!";

  return (
    <div className="fe-news">
      <div className="fe-news-layout">
        {/* Левая колонка: без блоков, на фоне — полускрытый логотип Джимми и текст по центру */}
        <aside className="fe-news-mascot-col">
          <JimmyWatermark />

          <span className="fe-jimmy-name">Джимми</span>
          <p className="fe-jimmy-text">{jimmySpeech}</p>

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

            {data?.current_version && (
              <span className="fe-jimmy-ver">
                Установлена v{data.current_version}
              </span>
            )}
          </div>
        </aside>

        {/* Правая колонка: блок с релизами */}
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

          {loading && releases.length === 0 && !error && (
            <div className="fe-news-state-card">
              <p className="fe-home-empty">Загружаем релизы с GitHub...</p>
            </div>
          )}

          {!loading && !error && releases.length === 0 && (
            <div className="fe-news-state-card">
              <p className="fe-home-empty">
                Пока нет опубликованных релизов на GitHub.
              </p>
            </div>
          )}

          {releases.length > 0 && (
            <div className="fe-release-feed">
              {releases.map((rel, idx) => {
                const isLatest = idx === 0;
                const isCurrent =
                  data?.current_version &&
                  normalizeTag(rel.tag_name) ===
                    normalizeTag(data.current_version);

                return (
                  <article
                    key={rel.id}
                    className={`fe-release-card ${isLatest ? "is-latest" : ""}`}
                  >
                    <div className="fe-release-head">
                      <div className="fe-release-badges">
                        <span
                          className={`fe-release-tag ${
                            isLatest ? "is-latest" : ""
                          }`}
                        >
                          {rel.tag_name}
                        </span>

                        {isLatest && (
                          <span className="fe-release-pill is-new">
                            Последний
                          </span>
                        )}

                        {isCurrent && (
                          <span className="fe-release-pill is-installed">
                            Установлен
                          </span>
                        )}

                        {rel.prerelease && (
                          <span className="fe-release-pill">Pre-release</span>
                        )}
                      </div>

                      {rel.published_at && (
                        <span className="fe-release-date">
                          {formatReleaseDate(rel.published_at)}
                        </span>
                      )}
                    </div>

                    <h3 className="fe-release-title">{rel.title}</h3>

                    <ReleaseBody body={rel.body} />

                    <div className="fe-release-footer">
                      <button
                        type="button"
                        className="fe-release-gh-btn"
                        onClick={() => openUrl(rel.html_url)}
                      >
                        Открыть на GitHub ↗
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
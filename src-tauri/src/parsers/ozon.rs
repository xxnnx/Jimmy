use std::sync::{
    atomic::{AtomicU64, Ordering},
    mpsc,
};
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::{
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, webview::PageLoadEvent,
};
use url::Url;

use super::models::ParsedProduct;

static OZON_WINDOW_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Deserialize)]
struct OzonWebViewPayload {
    name: Option<String>,
    price: Option<i64>,
    image_url: Option<String>,
    error: Option<String>,
    rating: Option<f64>,
}

fn normalize_ozon_url(raw_url: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw_url.trim()).map_err(|_| "Некорректная ссылка".to_string())?;

    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Поддерживаются только HTTP и HTTPS ссылки".into());
    }

    let host = parsed
        .host_str()
        .ok_or("Не удалось определить домен")?
        .to_lowercase();

    if host != "ozon.ru" && !host.ends_with(".ozon.ru") {
        return Err("Ссылка не относится к Ozon".into());
    }

    let path = parsed.path();

    // Короткие ссылки вида https://ozon.ru/t/... оставляем для редиректа
    if path.starts_with("/t/") {
        let mut clean = Url::parse("https://ozon.ru").map_err(|e| e.to_string())?;
        clean.set_path(path);
        return Ok(clean);
    }

    if path.starts_with("/product/") {
        let mut clean = Url::parse("https://www.ozon.ru").map_err(|e| e.to_string())?;
        clean.set_path(path);
        return Ok(clean);
    }

    Err("Вставь ссылку именно на карточку товара Ozon (/product/... или ozon.ru/t/...)".into())
}

const OZON_INIT_SCRIPT: &str = r#"
(function() {
  if (!location.hostname.includes("ozon")) return;
  if (window.__ozonHookInstalled) return;
  window.__ozonHookInstalled = true;
  window.__ozonCapturedProduct = null;
  window.__ozonResultSent = false;

  const parsePriceToKopecks = (val) => {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return Math.round(val * 100);
    }
    if (typeof val !== "string") return null;
    const cleaned = val.replace(/\u00a0|\u2009|\s/g, "").replace(/[^\d.,]/g, "");
    if (!cleaned) return null;
    const num = parseFloat(cleaned.replace(",", "."));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  };

  window.__ozonSendResult = (obj) => {
    if (window.__ozonResultSent) return;
    window.__ozonResultSent = true;
    try { window.stop(); } catch (_) {}
    const encoded = encodeURIComponent(JSON.stringify(obj));
    window.location.href = "https://ozon-result.invalid/?data=" + encoded;
  };

  const extractFromWidgetStates = (widgetStates) => {
    if (!widgetStates || typeof widgetStates !== "object") return null;

    window.__ozonLastWidgetKeys = Object.keys(widgetStates);

    let name = null;
    let price = null;
    let image = null;
    let outOfStock = false;
    let rating = null;

    for (const [key, rawVal] of Object.entries(widgetStates)) {
      let data = rawVal;
      if (typeof rawVal === "string") {
        try { data = JSON.parse(rawVal); } catch (_) { continue; }
      }
      if (!data || typeof data !== "object") continue;

      if (key.startsWith("webProductHeading")) {
        if (typeof data.title === "string" && data.title.trim()) {
          name = data.title.trim();
        }
      } else if (
        key.startsWith("webReviewProductScore") || key.startsWith("webSingleProductScore")
      ) {
        const rawR = Number(data.rating ?? data.score ?? data.totalScore ?? 0);
        if (Number.isFinite(rawR) && rawR > 0 && rawR <= 5) {
          rating = Math.round(rawR * 10) / 10;
        }
      }
      else if (key.startsWith("webPrice")) {
        if (data.isAvailable === false) {
          outOfStock = true;
        }
        // Берём цену с Ozon Картой (cardPrice) или обычную (price)
        const p =
          parsePriceToKopecks(data.cardPrice) ??
          parsePriceToKopecks(data.price);
        if (p) price = p;
      } else if (key.startsWith("webOutOfStock")) {
        outOfStock = true;
      } else if (key.startsWith("webGallery")) {
        if (typeof data.coverImage === "string" && data.coverImage.startsWith("https://")) {
          image = data.coverImage;
        } else if (Array.isArray(data.images) && data.images[0]?.src?.startsWith("https://")) {
          image = data.images[0].src;
        }
      }
    }

    if (outOfStock && !price) {
      return { error: "Товар закончился на Ozon" };
    }
    if (name && price) {
      return { name, price, image_url: image, rating };
    }
    return null;
  };

  const tryExtractFromJson = (json) => {
    try {
      if (!json || typeof json !== "object") return;
      const ws = json.widgetStates || json.data?.widgetStates;
      const res = extractFromWidgetStates(ws);
      if (!res) return;

      if (res.error) {
        window.__ozonSendResult({ error: res.error });
        return;
      }

      window.__ozonCapturedProduct = res;
      setTimeout(() => {
        if (window.__ozonResultSent) return;
        const img =
          res.image_url ||
          document.querySelector('meta[property="og:image"]')?.content ||
          document.querySelector('[data-widget="webGallery"] img')?.src ||
          null;
        window.__ozonSendResult({
          name: res.name,
          price: res.price,
          image_url: img && img.startsWith("https://") ? img : null,
          rating: res.rating ?? null,
        });
      }, 100);
    } catch (_) {}
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function(...args) {
      const response = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (reqUrl.includes("entrypoint-api") || reqUrl.includes("page/json")) {
          response.clone().json().then(tryExtractFromJson).catch(() => {});
        }
      } catch (_) {}
      return response;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, reqUrl, ...rest) {
    this.__ozonUrl = typeof reqUrl === "string" ? reqUrl : "";
    return origOpen.call(this, method, reqUrl, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    this.addEventListener("load", function() {
      try {
        if (
          this.__ozonUrl &&
          (this.__ozonUrl.includes("entrypoint-api") || this.__ozonUrl.includes("page/json"))
        ) {
          if (this.responseType === "" || this.responseType === "text") {
            tryExtractFromJson(JSON.parse(this.responseText));
          } else if (this.responseType === "json") {
            tryExtractFromJson(this.response);
          }
        }
      } catch (_) {}
    });
    return origSend.apply(this, args);
  };
})();
"#;

const OZON_PAGE_SCRIPT: &str = r#"
(async function() {
  if (window.__ozonResultSent || window.__ozonParserRunning) return;
  window.__ozonParserRunning = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const send = (obj) => {
    if (typeof window.__ozonSendResult === "function") {
      window.__ozonSendResult(obj);
    } else {
      const encoded = encodeURIComponent(JSON.stringify(obj));
      window.location.href = "https://ozon-result.invalid/?data=" + encoded;
    }
  };

  const parseRub = (text) => {
    if (!text) return null;
    const cleaned = String(text).replace(/\u00a0|\u2009|\s/g, "");
    const match = cleaned.match(/(\d+(?:[.,]\d{1,2})?)₽/);
    if (!match) return null;
    const num = parseFloat(match[1].replace(",", "."));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  };

  const getDomRating = () => {
    // 1. Сначала ищем в известных виджетах и ссылках на отзывы
    const containers = document.querySelectorAll(
      '[data-widget="webSingleProductScore"], [data-widget="webReviewProductScore"], a[href*="section-reviews"], a[href*="reviews"]'
    );
    for (const el of containers) {
      const m = (el.innerText || "")
        .replace(",", ".")
        .match(/(?:^|[^\d.])([1-4]\.\d|5(?:\.0)?)(?!\d)/);
      if (m) {
        const v = parseFloat(m[1]);
        if (Number.isFinite(v) && v > 0 && v <= 5) return Math.round(v * 10) / 10;
      }
    }

    // 2. Запасной поиск по формату "4.8 • 73 отзыва" (как в твоём div)
    const candidates = document.querySelectorAll('div, span, a');
    for (const el of candidates) {
      if (el.children.length > 2) continue;
      const text = (el.innerText || "").trim();
      if (!text || text.length > 40) continue;

      // Ищем строку вида "4.8 • 73 отзыва" / "4,8 · 12 отзывов" / "4.8 • 1 оценка"
      const m = text
        .replace(",", ".")
        .match(/^([1-4]\.\d|5(?:\.0)?)\s*[•·]\s*\d+/);
      if (m) {
        const v = parseFloat(m[1]);
        if (Number.isFinite(v) && v > 0 && v <= 5) return Math.round(v * 10) / 10;
      }
    }

    return null;
  };

  const debugRatingHints = () => {
    const keys = window.__ozonLastWidgetKeys || [];
    const reviewTexts = Array.from(
      document.querySelectorAll('[data-widget*="Review"], [data-widget*="Score"], [data-widget*="Rating"], a[href*="reviews"]')
    )
      .map((el) => (el.innerText || "").trim().replace(/\s+/g, " "))
      .filter(Boolean)
      .slice(0, 8);
    return { keys, reviewTexts };
  };

  const getImage = () => {
    const src =
      document.querySelector('meta[property="og:image"]')?.content ||
      document.querySelector('[data-widget="webGallery"] img')?.src ||
      null;
    return src && src.startsWith("https://") ? src : null;
  };

  const tryReadSsrStates = () => {
    let name = null;
    let price = null;
    let rating = null;
    let outOfStock = false;

    const headEl = document.querySelector('[id^="state-webProductHeading"][data-state]');
    if (headEl) {
      try {
        const d = JSON.parse(headEl.getAttribute("data-state") || "{}");
        if (typeof d.title === "string" && d.title.trim()) name = d.title.trim();
      } catch (_) {}
    }

    const priceEl = document.querySelector('[id^="state-webPrice"][data-state]');
    if (priceEl) {
      try {
        const d = JSON.parse(priceEl.getAttribute("data-state") || "{}");
        if (d.isAvailable === false) outOfStock = true;
        const p = parseRub(d.cardPrice) ?? parseRub(d.price);
        if (p) price = p;
      } catch (_) {}
    }

    const scoreEl = document.querySelector(
      '[id^="state-webSingleProductScore"][data-state], [id^="state-webReviewProductScore"][data-state]'
    );
    if (scoreEl) {
      try {
        const d = JSON.parse(scoreEl.getAttribute("data-state") || "{}");
        const rawR = parseFloat(
          String(d.rating ?? d.score ?? d.totalScore ?? "0").replace(",", ".")
        );
        if (Number.isFinite(rawR) && rawR > 0 && rawR <= 5) {
          rating = Math.round(rawR * 10) / 10;
        }
      } catch (_) {}
    }

    if (document.querySelector('[data-widget="webOutOfStock"]')) {
      outOfStock = true;
    }

    if (outOfStock && !price) return { error: "Товар закончился на Ozon" };
    if (name && price) return { name, price, image_url: getImage(), rating: rating ?? getDomRating(), }
    return null;
  };

  const tryReadJsonLd = () => {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const raw = JSON.parse(s.textContent || "null");
        const list = Array.isArray(raw) ? raw : [raw];
        for (const item of list) {
          if (item && item["@type"] === "Product" && item.name && item.offers) {
            const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
            const num = parseFloat(String(offer?.price || "").replace(",", "."));
            if (Number.isFinite(num) && num > 0) {
              const rawR = parseFloat(
                String(item.aggregateRating?.ratingValue ?? "0").replace(",", ".")
              );
              const rating =
                Number.isFinite(rawR) && rawR > 0 && rawR <= 5
                  ? Math.round(rawR * 10) / 10
                  : getDomRating();

              return {
                name: String(item.name).trim(),
                price: Math.round(num * 100),
                image_url: getImage(),
                rating,
              };
            }
          }
        }
      } catch (_) {}
    }
    return null;
  };

  for (let i = 0; i < 45; i++) {
    if (window.__ozonResultSent) return;

    if (window.__ozonCapturedProduct) {
      const d = window.__ozonCapturedProduct;
      const hints = debugRatingHints();
      console.log("OZON_RATING_DEBUG:", JSON.stringify(hints));
      send({ name: d.name, price: d.price, image_url: d.image_url || getImage(), rating: d.rating ?? getDomRating(), });
      return;
    }

    const ssr = tryReadSsrStates();
    if (ssr) {
      send(ssr);
      return;
    }

    const heading = document.querySelector('[data-widget="webProductHeading"] h1');
    const priceWidget = document.querySelector('[data-widget="webPrice"]');
    if (heading && priceWidget) {
      // Короткая пауза, чтобы успел долететь XHR widgetStates, если он уже в пути
      await sleep(150);
      if (window.__ozonResultSent) return;
      if (window.__ozonCapturedProduct) {
        const d = window.__ozonCapturedProduct;
        const hints = debugRatingHints();
        console.log("OZON_RATING_DEBUG:", JSON.stringify(hints));
        send({ name: d.name, price: d.price, image_url: d.image_url || getImage(), rating: d.rating ?? getDomRating(), });
        return;
      }
      const ssrLate = tryReadSsrStates();
      if (ssrLate) {
        send(ssrLate);
        return;
      }
      break;
    }

    await sleep(180);
  }

  const bodyText = (document.body?.innerText || "").toLowerCase();
  if (
    bodyText.includes("доступ ограничен") ||
    bodyText.includes("подтвердите, что вы не бот") ||
    bodyText.includes("incapsula")
  ) {
    send({ error: "Ozon заблокировал запрос (антибот/капча — проверь без VPN)" });
    return;
  }

  if (document.querySelector('[data-widget="webOutOfStock"]')) {
    send({ error: "Товар закончился на Ozon" });
    return;
  }

  // Запасной разбор DOM
  const titleEl =
    document.querySelector('[data-widget="webProductHeading"] h1') ||
    document.querySelector("h1");
  const name = titleEl?.innerText?.trim();

  if (!name || name.length < 3) {
    const ld = tryReadJsonLd();
    if (ld) {
      send(ld);
      return;
    }
    send({ error: "Не удалось получить название товара на Ozon" });
    return;
  }

  let price = null;
  const priceWidget = document.querySelector('[data-widget="webPrice"]');
  if (priceWidget) {
    const foundPrices = [];
    const candidates = priceWidget.querySelectorAll("span, div");
    for (const el of candidates) {
      if (el.closest("s, del")) continue;
      if (el.children.length > 0) continue;

      const text = (el.innerText || "").trim();
      const lower = text.toLowerCase();
      if (
        lower.includes("/мес") ||
        lower.includes("в месяц") ||
        lower.includes("платеж") ||
        lower.includes("рассроч") ||
        lower.includes("долями") ||
        lower.includes("сплит")
      ) {
        continue;
      }

      const style = window.getComputedStyle(el);
      if (style.textDecorationLine && style.textDecorationLine.includes("line-through")) {
        continue;
      }

      const p = parseRub(text);
      if (p) foundPrices.push(p);
    }

    if (foundPrices.length > 0) {
      price = Math.min(...foundPrices);
    } else {
      price = parseRub(priceWidget.innerText);
    }
  }

  if (!price) {
    const ld = tryReadJsonLd();
    if (ld) {
      send(ld);
      return;
    }
    send({ error: "Не удалось получить цену товара на Ozon (возможно, нет в наличии)" });
    return;
  }

  const hints = debugRatingHints();
  console.log("OZON_RATING_DEBUG:", JSON.stringify(hints));
  send({ name, price, image_url: getImage(), rating: getDomRating() });
})();
"#;

pub struct OzonSession {
    app: AppHandle,
    label: String,
    window: Option<WebviewWindow>,
    rx: Option<mpsc::Receiver<Result<String, String>>>,
}

impl OzonSession {
    pub fn new(app: &AppHandle) -> Self {
        Self {
            app: app.clone(),
            label: Self::next_label(),
            window: None,
            rx: None,
        }
    }

    fn next_label() -> String {
        format!(
            "ozon-parser-{}",
            OZON_WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed)
        )
    }

    fn reset_window(&mut self, clear_data: bool) {
        if let Some(win) = self.window.take() {
            if clear_data {
                let _ = win.clear_all_browsing_data();
            }
            let _ = win.close();
        }
        self.rx = None;
        self.label = Self::next_label();
    }

    pub fn fetch_product(&mut self, url: &str) -> Result<ParsedProduct, String> {
        match self.fetch_once(url, false) {
            Ok(product) => Ok(product),
            Err(err) if err.contains("заблокировал") || err.contains("антибот") => {
                self.reset_window(true);
                std::thread::sleep(Duration::from_millis(800));

                let res = self.fetch_once(url, true);
                self.reset_window(false);
                res
            }
            Err(err) => Err(err),
        }
    }

    fn fetch_once(&mut self, url: &str, incognito: bool) -> Result<ParsedProduct, String> {
        let target_url = normalize_ozon_url(url)?;

        if let (Some(win), Some(rx)) = (&self.window, &self.rx) {
            while rx.try_recv().is_ok() {}
            win.navigate(target_url)
                .map_err(|e| format!("Ошибка перехода WebView Ozon: {e}"))?;
        } else {
            let (tx, rx) = mpsc::channel::<Result<String, String>>();
            let tx_nav = tx.clone();
            let tx_load = tx;

            let win =
                WebviewWindowBuilder::new(&self.app, &self.label, WebviewUrl::External(target_url))
                    .visible(false)
                    .incognito(incognito)
                    .inner_size(960.0, 640.0)
                    .initialization_script(OZON_INIT_SCRIPT)
                    .on_navigation(move |nav_url| {
                        if nav_url.host_str() == Some("ozon-result.invalid") {
                            if let Some((_, raw)) = nav_url.query_pairs().find(|(k, _)| k == "data")
                            {
                                let _ = tx_nav.send(Ok(raw.into_owned()));
                            }
                            return false;
                        }
                        true
                    })
                    .on_page_load(move |window, payload| {
                        if let PageLoadEvent::Finished = payload.event() {
                            let is_ozon = payload
                                .url()
                                .host_str()
                                .map(|h| h.contains("ozon"))
                                .unwrap_or(false);
                            if is_ozon {
                                if let Err(e) = window.eval(OZON_PAGE_SCRIPT) {
                                    let _ = tx_load.send(Err(format!("Ошибка выполнения JS: {e}")));
                                }
                            }
                        }
                    })
                    .build()
                    .map_err(|e| format!("Не удалось открыть WebView Ozon: {e}"))?;

            self.window = Some(win);
            self.rx = Some(rx);
        }

        let rx = self
            .rx
            .as_ref()
            .ok_or("Канал WebView Ozon не инициализирован")?;
        let deadline = Instant::now() + Duration::from_secs(25);

        let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
            return Err("Таймаут загрузки страницы Ozon".into());
        };

        let raw_json = rx.recv_timeout(remaining).map_err(|_| {
            "Таймаут загрузки страницы Ozon (возможно, антибот/капча)".to_string()
        })??;

        let payload: OzonWebViewPayload = serde_json::from_str(&raw_json)
            .map_err(|e| format!("Ошибка разбора ответа WebView Ozon: {e}"))?;

        if let Some(err) = payload.error {
            return Err(err);
        }

        let name = payload
            .name
            .ok_or("Не удалось получить название товара на Ozon")?;
        let price = payload
            .price
            .ok_or("Не удалось получить цену товара на Ozon")?;

        let safe_image = payload.image_url.filter(|img| img.starts_with("https://"));
        let safe_rating = payload.rating.filter(|&r| r.is_finite() && r > 0.0 && r <= 5.0);

        println!(
            "OZON PARSED: name='{}', price={} копеек, rating={:?}",
            name, price, safe_rating
        );

        Ok(ParsedProduct {
            name,
            price,
            image_url: safe_image,
            rating: safe_rating,
        })
    }
}

impl Drop for OzonSession {
    fn drop(&mut self) {
        if let Some(win) = self.window.take() {
            let _ = win.close();
        } else if let Some(win) = self.app.get_webview_window(&self.label) {
            let _ = win.close();
        }
    }
}

pub async fn parse_product(app: &AppHandle, url: &str) -> Result<ParsedProduct, String> {
    let app = app.clone();
    let url = url.to_string();

    tauri::async_runtime::spawn_blocking(move || {
        let mut session = OzonSession::new(&app);
        session.fetch_product(&url)
    })
    .await
    .map_err(|e| format!("Ошибка ожидания парсера Ozon: {e}"))?
}

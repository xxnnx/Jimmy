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

static WINDOW_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Deserialize)]
struct WebViewPayload {
    nm_id: Option<u64>,
    name: Option<String>,
    price: Option<i64>,
    image_url: Option<String>,
    error: Option<String>,
    rating: Option<f64>
}

fn extract_nm_id(raw_url: &str) -> Result<u64, String> {
    let parsed = Url::parse(raw_url).map_err(|_| "Некорректная ссылка".to_string())?;

    if let Some(segments) = parsed.path_segments() {
        let segments: Vec<&str> = segments.collect();

        for pair in segments.windows(2) {
            if pair[0] == "catalog" {
                if let Ok(id) = pair[1].parse::<u64>() {
                    return Ok(id);
                }
            }
        }

        for seg in segments {
            if seg.len() >= 5 && seg.chars().all(|c| c.is_ascii_digit()) {
                if let Ok(id) = seg.parse::<u64>() {
                    return Ok(id);
                }
            }
        }
    }

    if let Some((_, val)) = parsed.query_pairs().find(|(k, _)| k == "nm") {
        if let Ok(id) = val.parse::<u64>() {
            return Ok(id);
        }
    }

    Err("Не удалось найти артикул товара в ссылке Wildberries".into())
}

const INIT_SCRIPT: &str = r#"
(function() {
  if (!location.hostname.includes("wildberries")) return;
  if (window.__wbHookInstalled) return;
  window.__wbHookInstalled = true;
  window.__wbCapturedProduct = null;
  window.__wbResultSent = false;

  const getCurrentNmId = () => {
    const m = location.pathname.match(/\/catalog\/(\d+)/);
    if (m) return Number(m[1]);
    const q = new URLSearchParams(location.search).get("nm");
    return q ? Number(q) : 0;
  };

  window.__wbFindProductImg = (id) => {
  const idStr = id ? String(id) : "";
  const imgs = Array.from(document.querySelectorAll("img"));

  // 1. Точное попадание по артикулу в URL и /images/ (например, basket-27.wbbasket.ru/.../495729631/images/c516x688/1.webp)
  for (const img of imgs) {
    const raw = img.currentSrc || img.src || img.getAttribute("data-src") || "";
    const src = raw.startsWith("//") ? "https:" + raw : raw;
    if (!src || !src.startsWith("https://")) continue;
    const u = src.toLowerCase();
    if (u.includes(".svg") || u.includes("/site/i/") || u.includes("marketplace-og") || u.includes("logo")) continue;
    if (idStr && u.includes(`/${idStr}/images/`)) return src;
  }

  // 2. Fallback: любой wbbasket.ru с путём товара /images/big|c516x688|c246x328/
  for (const img of imgs) {
    const raw = img.currentSrc || img.src || img.getAttribute("data-src") || "";
    const src = raw.startsWith("//") ? "https:" + raw : raw;
    if (!src || !src.startsWith("https://")) continue;
    const u = src.toLowerCase();
    if (u.includes(".svg") || u.includes("/site/i/") || u.includes("marketplace-og") || u.includes("logo")) continue;
    if (
      u.includes("wbbasket.ru") &&
      (u.includes("/images/c516x688/") || u.includes("/images/big/") || u.includes("/images/c246x328/"))
    ) {
      return src;
    }
  }

  return null;
};

  window.__wbSendResult = (obj) => {
    if (window.__wbResultSent) return;
    window.__wbResultSent = true;
    try { window.stop(); } catch (_) {}
    const encoded = encodeURIComponent(JSON.stringify(obj));
    window.location.href = "https://wb-result.invalid/?data=" + encoded;
  };

  const tryExtractFromJson = (json) => {
    try {
      if (!json || typeof json !== "object") return;
      const nmId = getCurrentNmId();
      if (!nmId) return;

      const products = json.products || (json.data && json.data.products) || null;
      if (!Array.isArray(products)) return;

      const item = products.find((p) => Number(p.id) === nmId);
      if (!item || !item.name) return;

      const prices = (item.sizes || [])
        .map((s) => s && s.price && (s.price.product > 0 ? s.price.product : s.price.basic))
        .filter((p) => typeof p === "number" && p > 0);

      if (prices.length === 0) return;

      const price = Math.min(...prices);
      const seller = (item.supplier || item.brand || "").trim();
      const cleanTitle = item.name.trim();
      const name = seller
        ? seller + " / " + cleanTitle
        : cleanTitle;
      const rawRating = Number(item.reviewRating ?? item.nmReviewRating ?? item.rating ?? 0);
      const rating = Number.isFinite(rawRating) && rawRating > 0 && rawRating <= 5
        ? Math.round(rawRating * 10) / 10
        : null;

      window.__wbCapturedProduct = { nm_id: nmId, name, price, rating };

      setTimeout(() => {
        if (window.__wbResultSent) return;
        const img = typeof window.__wbFindProductImg === "function"
          ? window.__wbFindProductImg(nmId)
          : null;
        window.__wbSendResult({ nm_id: nmId, name, price, image_url: img, rating });
      }, 150);
    } catch (_) {}
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function(...args) {
      const response = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (reqUrl.includes("detail") || reqUrl.includes("card")) {
          response.clone().json().then(tryExtractFromJson).catch(() => {});
        }
      } catch (_) {}
      return response;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, reqUrl, ...rest) {
    this.__wbUrl = typeof reqUrl === "string" ? reqUrl : "";
    return origOpen.call(this, method, reqUrl, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    this.addEventListener("load", function() {
      try {
        if (this.__wbUrl && (this.__wbUrl.includes("detail") || this.__wbUrl.includes("card"))) {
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

const PAGE_SCRIPT: &str = r#"
(async function() {
  if (window.__wbResultSent || window.__wbParserRunning) return;
  window.__wbParserRunning = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const m = location.pathname.match(/\/catalog\/(\d+)/);
  const nmId = m ? Number(m[1]) : null;

  const normalizeWbUrl = (raw) => {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (trimmed.startsWith("//")) return "https:" + trimmed;
    if (trimmed.startsWith("http://")) return "https://" + trimmed.slice(7);
    return trimmed;
  };

  const isBadWbImage = (url) => {
    if (!url || !url.startsWith("https://")) return true;
    const u = url.toLowerCase();
    return (
      u.includes("/site/i/") ||
      u.includes("marketplace-og") ||
      u.includes("og-win") ||
      u.includes("logo") ||
      u.includes("icon") ||
      u.includes("favicon") ||
      u.includes("sprite") ||
      u.includes("avatar") ||
      u.includes("placeholder") ||
      u.includes("no-photo") ||
      u.includes(".svg")
    );
  };

  const getProductImage = (nmId) => {
    const idStr = nmId ? String(nmId) : "";

    const imgs = Array.from(document.querySelectorAll("img"));
    const candidates = imgs
      .map((img) => {
        const rawSrc =
          img.currentSrc ||
          img.src ||
          img.getAttribute("data-src") ||
          img.getAttribute("data-orig-src") ||
          "";
        const src = normalizeWbUrl(rawSrc);
        if (!src || isBadWbImage(src)) return null;

        const rect = img.getBoundingClientRect
          ? img.getBoundingClientRect()
          : { width: 0, height: 0 };
        const natW = img.naturalWidth || rect.width || 0;
        const natH = img.naturalHeight || rect.height || 0;
        const inHeaderOrNav = Boolean(img.closest("header, nav, footer"));
        const onBasket = src.includes("wbbasket.ru");
        const matchesNm = idStr ? src.includes(`/${idStr}/`) : false;
        const isProductImagePath =
          src.includes("/images/big/") ||
          src.includes("/images/c516x688/") ||
          src.includes("/images/c246x328/") ||
          src.includes("/images/tm/");

        if (natW > 0 && natH > 0 && Math.max(natW, natH) < 100 && !matchesNm) {
          return null;
        }

        let score = 0;
        if (matchesNm) score += 60;
        if (isProductImagePath) score += 30;
        if (onBasket) score += 20;
        if (!inHeaderOrNav) score += 15;
        if (natW >= 200 && natH >= 200) score += 20;

        return { src, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);

    if (candidates.length > 0) {
      return candidates[0].src;
    }

    const og = normalizeWbUrl(
      document.querySelector('meta[property="og:image"]')?.content || ""
    );
    if (og && !isBadWbImage(og)) {
      return og;
    }

    return null;
  };

  const send = (obj) => {
    if (typeof window.__wbSendResult === "function") {
      window.__wbSendResult({ nm_id: nmId, ...obj });
    } else {
      const encoded = encodeURIComponent(JSON.stringify({ nm_id: nmId, ...obj }));
      window.location.href = "https://wb-result.invalid/?data=" + encoded;
    }
  };

  // Быстрый опрос, если JSON чуть задержался после Finished
  for (let i = 0; i < 45; i++) {
    if (window.__wbResultSent) return;
    if (window.__wbCapturedProduct) {
      const data = window.__wbCapturedProduct;
      const img = typeof window.__wbFindProductImg === "function"
        ? window.__wbFindProductImg(nmId)
        : null;
      send({
        name: data.name,
        price: data.price,
        image_url: img,
        rating: data.rating ?? getRating(),
      });
      return;
    }
    await sleep(120);
  }

  // Запасной вариант по DOM
  const getRealTitle = () => {
    const prioritySelectors = [
      '[class*="productTitle"]',
      '[class*="product-page__title"]',
      'h1[class*="product"]',
      'h1[class*="Title"]'
    ];
    for (const sel of prioritySelectors) {
      const txt = document.querySelector(sel)?.innerText?.trim();
      if (txt && /[а-яА-Яa-zA-Z]{2,}/.test(txt)) return txt;
    }
    for (const h1 of document.querySelectorAll("h1")) {
      const txt = h1.innerText?.trim();
      if (txt && txt.length >= 4 && /[а-яА-Яa-zA-Z]{2,}/.test(txt)) return txt;
    }
    const og = document.querySelector('meta[property="og:title"]')?.content?.trim();
    if (og && /[а-яА-Яa-zA-Z]{2,}/.test(og)) return og;
    return null;
  };

  const parseRubPrice = (text) => {
    if (!text) return null;
    const cleaned = text.replace(/\u00a0|\s/g, "");
    const match = cleaned.match(/(\d+(?:[.,]\d{1,2})?)₽/);
    if (!match) return null;
    const num = parseFloat(match[1].replace(",", "."));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  };

  let price = null;
  const priceSelectors = [
    '[class*="priceBlockWalletPrice"]',
    '[class*="priceBlockFinalPrice"]',
    '[class*="priceBlock"] ins',
    '[class*="price-block"] ins',
    'ins[class*="price"]',
    '[class*="finalPrice"]'
  ];

  const getRating = () => {
    const el = document.querySelector(
    '[class*="productReviewRating"], [class*="address-rate-mini"], [data-link*="feedbacks"]'
    );
    if (!el) return null;
    const m = (el.innerText || "").replace(",", ".").match(/\b(1-4?|5(?:.0{1,2})?)\b/);
    if (!m) return null;
    const v = parseFloat(m[1]);
    return Number.isFinite(v) && v > 0 && v <= 5 ? Math.round(v * 10) / 10 : null;
  };

  for (const sel of priceSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      price = parseRubPrice(el.innerText);
      if (price) break;
    }
  }

  const name = getRealTitle();
  if (!name) {
    send({ error: "Не удалось получить название товара" });
    return;
  }
  if (!price) {
    send({ error: "Не удалось получить цену (возможно, товара нет в наличии)" });
    return;
  }

  const debugImgs = Array.from(document.querySelectorAll("img")).map((i) => ({
    src: i.currentSrc || i.src || (i.dataset && i.dataset.src) || "",
    w: i.naturalWidth || 0,
    h: i.naturalHeight || 0,
  }));

  send({ name, price, image_url: getImage(), rating: getRating() });
})();
"#;

pub struct WbSession {
    app: AppHandle,
    label: String,
    window: Option<WebviewWindow>,
    rx: Option<mpsc::Receiver<Result<String, String>>>,
}

impl WbSession {
    pub fn new(app: &AppHandle) -> Self {
        Self {
            app: app.clone(),
            label: format!(
                "wb-parser-{}",
                WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed)
            ),
            window: None,
            rx: None,
        }
    }

    pub fn fetch_product(&mut self, url: &str) -> Result<ParsedProduct, String> {
        let nm_id = extract_nm_id(url)?;
        let target_url: Url = format!("https://www.wildberries.ru/catalog/{nm_id}/detail.aspx")
            .parse()
            .map_err(|e| format!("Ошибка URL: {e}"))?;

        if let (Some(win), Some(rx)) = (&self.window, &self.rx) {
            // Очищаем возможные запоздалые сообщения и просто переключаем URL в том же окне
            while rx.try_recv().is_ok() {}
            win.navigate(target_url)
                .map_err(|e| format!("Ошибка перехода WebView: {e}"))?;
        } else {
            let (tx, rx) = mpsc::channel::<Result<String, String>>();
            let tx_nav = tx.clone();
            let tx_load = tx;

            let win =
                WebviewWindowBuilder::new(&self.app, &self.label, WebviewUrl::External(target_url))
                    .visible(false)
                    .inner_size(960.0, 640.0)
                    .initialization_script(INIT_SCRIPT)
                    .on_navigation(move |nav_url| {
                        if nav_url.host_str() == Some("wb-result.invalid") {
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
                            let is_wb = payload
                                .url()
                                .host_str()
                                .map(|h| h.contains("wildberries"))
                                .unwrap_or(false);
                            if is_wb {
                                if let Err(e) = window.eval(PAGE_SCRIPT) {
                                    let _ = tx_load.send(Err(format!("Ошибка выполнения JS: {e}")));
                                }
                            }
                        }
                    })
                    .build()
                    .map_err(|e| format!("Не удалось открыть WebView: {e}"))?;

            self.window = Some(win);
            self.rx = Some(rx);
        }

        let rx = self.rx.as_ref().ok_or("Канал WebView не инициализирован")?;
        let deadline = Instant::now() + Duration::from_secs(20);

        loop {
            let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
                return Err(
                    "Таймаут загрузки страницы Wildberries (возможно, антибот/капча)".into(),
                );
            };

            let raw_json = rx.recv_timeout(remaining).map_err(|_| {
                "Таймаут загрузки страницы Wildberries (возможно, антибот/капча)".to_string()
            })??;

            let payload: WebViewPayload = serde_json::from_str(&raw_json)
                .map_err(|e| format!("Ошибка разбора ответа WebView: {e}"))?;

            // Отсеиваем возможный запоздавший ответ от прошлого товара
            if let Some(got_id) = payload.nm_id {
                if got_id != nm_id {
                    continue;
                }
            }

            if let Some(err) = payload.error {
                return Err(err);
            }

            let name = payload.name.ok_or("Не удалось получить название товара")?;
            let price = payload.price.ok_or("Не удалось получить цену товара")?;

            println!(
                "WB PARSED: id={}, name='{}', price={} копеек",
                nm_id, name, price
            );
            let safe_rating = payload.rating.filter(|&r| r.is_finite() && r > 0.0 && r <= 5.0);

            return Ok(ParsedProduct {
                name,
                price,
                image_url: payload.image_url,
                rating: safe_rating,
            });
        }
    }
}

impl Drop for WbSession {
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
        let mut session = WbSession::new(&app);
        session.fetch_product(&url)
    })
    .await
    .map_err(|e| format!("Ошибка ожидания парсера: {e}"))?
}

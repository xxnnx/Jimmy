use std::sync::{
    atomic::{AtomicU64, Ordering},
    mpsc,
};
use std::time::{Duration, Instant};

use serde::Deserialize;
use tauri::{
    webview::PageLoadEvent, AppHandle, Manager, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};
use url::Url;

use super::models::ParsedProduct;

static LETU_WINDOW_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Deserialize)]
struct LetuWebViewPayload {
    name: Option<String>,
    price: Option<i64>,
    image_url: Option<String>,
    error: Option<String>,
    rating: Option<f64>,
}

fn normalize_letu_url(raw_url: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw_url.trim()).map_err(|_| "Некорректная ссылка".to_string())?;

    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Поддерживаются только HTTP и HTTPS ссылки".into());
    }

    let host = parsed
        .host_str()
        .ok_or("Не удалось определить домен")?
        .to_lowercase();

    if host != "letu.ru" && !host.ends_with(".letu.ru") {
        return Err("Ссылка не относится к Л’Этуаль".into());
    }

    let path = parsed.path();
    if !path.starts_with("/product/") {
        return Err("Вставь ссылку именно на карточку товара Л’Этуаль (/product/...)".into());
    }

    let mut clean = Url::parse("https://www.letu.ru").map_err(|e| e.to_string())?;
    clean.set_path(path);
    Ok(clean)
}

const LETU_INIT_SCRIPT: &str = r#"
(function() {
  if (!location.hostname.includes("letu")) return;
  if (window.__letuHookInstalled) return;
  window.__letuHookInstalled = true;
  window.__letuCapturedProduct = null;
  window.__letuResultSent = false;

  const toKopecks = (val) => {
    if (typeof val === "number" && Number.isFinite(val) && val > 0) {
      return Math.round(val * 100);
    }
    if (typeof val === "string") {
      const cleaned = val.replace(/\u00a0|\u2009|\s/g, "").replace(/[^\d.,]/g, "");
      if (!cleaned) return null;
      const num = parseFloat(cleaned.replace(",", "."));
      return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
    }
    return null;
  };

  const getSkuFromPath = () => {
    const m = location.pathname.match(/\/sku\/(\d+)/);
    return m ? m[1] : null;
  };

  window.__letuSendResult = (obj) => {
    if (window.__letuResultSent) return;
    window.__letuResultSent = true;
    try { window.stop(); } catch (_) {}
    const encoded = encodeURIComponent(JSON.stringify(obj));
    window.location.href = "https://letu-result.invalid/?data=" + encoded;
  };

  const tryExtractFromJson = (json) => {
    try {
      if (!json || typeof json !== "object") return;
      const product = json.product || (json.data && json.data.product) || json;
      if (!product || typeof product !== "object") return;

      const rawName = product.displayName || product.name || product.title;
      if (typeof rawName !== "string" || !rawName.trim()) return;

      const rawR = Number(product.averageRating ?? product.ratingValue ?? product.rating ?? 0);
      const rating =Number.isFinite(rawR) && rawR > 0 && rawR <= 5? Math.round(rawR * 10) / 10 : null;

      const brand =
        (typeof product.brand === "string" ? product.brand : product.brand?.name) ||
        product.brandName ||
        "";

      const cleanTitle = rawName.trim();
      const name =
        brand && !cleanTitle.toLowerCase().includes(brand.trim().toLowerCase())
          ? brand.trim() + " / " + cleanTitle
          : cleanTitle;

      const skus = Array.isArray(product.skus)
        ? product.skus
        : Array.isArray(product.childSKUs)
          ? product.childSKUs
          : null;

      const targetSkuId = getSkuFromPath();
      let activeSku = null;
      if (skus && skus.length > 0) {
        if (targetSkuId) {
          activeSku = skus.find(
            (s) => String(s.id || s.repositoryId || "") === targetSkuId
          );
        }
        if (!activeSku) {
          activeSku = skus.find((s) => s.inStock !== false && s.isAvailable !== false) || skus[0];
        }
      }

      const priceSource = activeSku || product;
      const price =
        toKopecks(priceSource.discountedPrice) ??
        toKopecks(priceSource.salePrice) ??
        toKopecks(priceSource.price?.amount) ??
        toKopecks(priceSource.price) ??
        toKopecks(priceSource.rawPrice);

      if (!price) return;

      let img =
        (activeSku && (activeSku.largeImageUrl || activeSku.imageUrl)) ||
        product.largeImageUrl ||
        product.imageUrl ||
        (Array.isArray(product.media) && product.media[0]?.url) ||
        null;

      if (typeof img === "string" && img.startsWith("/")) {
        img = "https://www.letu.ru" + img;
      }
      if (typeof img !== "string" || !img.startsWith("https://") || img.includes("stub-product")) {
        img = null;
      }

      window.__letuCapturedProduct = { name, price, image_url: img };

      setTimeout(() => {
        if (window.__letuResultSent) return;
        const domImg =
          img ||
          document.querySelector('meta[property="og:image"]')?.content ||
          null;
        window.__letuSendResult({
          name,
          price,
          rating,
          image_url:
            domImg && domImg.startsWith("https://") && !domImg.includes("stub-product")
              ? domImg
              : null,
        });
      }, 90);
    } catch (_) {}
  };

  const origFetch = window.fetch;
  if (origFetch) {
    window.fetch = async function(...args) {
      const response = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (reqUrl.includes("/s/api/product/") && !reqUrl.includes("listing")) {
          response.clone().json().then(tryExtractFromJson).catch(() => {});
        }
      } catch (_) {}
      return response;
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function(method, reqUrl, ...rest) {
    this.__letuUrl = typeof reqUrl === "string" ? reqUrl : "";
    return origOpen.call(this, method, reqUrl, ...rest);
  };
  XMLHttpRequest.prototype.send = function(...args) {
    this.addEventListener("load", function() {
      try {
        if (
          this.__letuUrl &&
          this.__letuUrl.includes("/s/api/product/") &&
          !this.__letuUrl.includes("listing")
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

const LETU_PAGE_SCRIPT: &str = r#"
(async function() {
  if (window.__letuResultSent || window.__letuParserRunning) return;
  window.__letuParserRunning = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const send = (obj) => {
    if (typeof window.__letuSendResult === "function") {
      window.__letuSendResult(obj);
    } else {
      const encoded = encodeURIComponent(JSON.stringify(obj));
      window.location.href = "https://letu-result.invalid/?data=" + encoded;
    }
  };

  const parseRub = (text) => {
    if (!text) return null;
    const cleaned = String(text).replace(/\u00a0|\u2009|\s/g, "");
    const match = cleaned.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:₽|руб)/i);
    if (!match) return null;
    const num = parseFloat(match[1].replace(",", "."));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  };

  const getImage = () => {
    const candidates = [
      document.querySelector('meta[property="og:image"]')?.content,
      document.querySelector('[class*="gallery"] img, [class*="slider"] img')?.src,
      document.querySelector('img[src*="letu.ru"]')?.src,
    ];
    for (const src of candidates) {
      if (src && src.startsWith("https://") && !src.includes("stub-product")) {
        return src;
      }
    }
    return null;
  };

  const getDomRating = () => {
    const selectors = ['[itemprop="ratingValue"]','[data-at-product-rating]','[class*="rating"]', ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;

      const candidate = el.getAttribute("content") || el.innerText || "";
      const m = String(candidate).replace(",", ".").match(/\b([1-4](?:\.\d{1,2})?|5(?:\.0{1,2})?)\b/);
      if (m) {
        const v = parseFloat(m[1]);
        if (Number.isFinite(v) && v > 0 && v <= 5) {
          return Math.round(v * 10) / 10;
        }
      }
    }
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
            const avail = String(offer?.availability || "").toLowerCase();
            if (avail.includes("outofstock")) {
              return { error: "Товар закончился в Л’Этуаль" };
            }
            const num = parseFloat(String(offer?.price || "").replace(",", "."));
            if (Number.isFinite(num) && num > 0) {
              const brand =
                typeof item.brand === "string" ? item.brand : item.brand?.name || "";
              const title = String(item.name).trim();
              const name =
                brand && !title.toLowerCase().includes(brand.trim().toLowerCase())
                  ? brand.trim() + " / " + title
                  : title;
              const rawR = parseFloat(String(item.aggregateRating?.ratingValue ?? "0").replace(",", "."));
              const rating = Number.isFinite(rawR) && rawR > 0 && rawR <= 5 ? Math.round(rawR * 10) / 10 : getDomRating();

              return {
                name,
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

  // Ждём рендера карточки / прохождения антибот-челленджа
  for (let i = 0; i < 45; i++) {
    if (window.__letuResultSent) return;

    if (window.__letuCapturedProduct) {
      const d = window.__letuCapturedProduct;
      send({ name: d.name, price: d.price, image_url: d.image_url || getImage(), rating: d.rating ?? getDomRating(), });
      return;
    }

    const h1 = document.querySelector("h1");
    if (h1 && h1.innerText && h1.innerText.trim().length > 2) {
      await sleep(200);
      if (window.__letuResultSent) return;
      if (window.__letuCapturedProduct) {
        const d = window.__letuCapturedProduct;
        send({ name: d.name, price: d.price, image_url: d.image_url || getImage(), rating: d.rating ?? getDomRating(), });
        return;
      }
      break;
    }

    await sleep(200);
  }

  const ld = tryReadJsonLd();
  if (ld) {
    send(ld);
    return;
  }

  const titleEl = document.querySelector("h1");
  const name = titleEl?.innerText?.trim();
  if (!name || name.length < 3) {
    send({ error: "Не удалось загрузить страницу Л’Этуаль (возможно, антибот/VPN)" });
    return;
  }

  const bodyText = (document.body?.innerText || "").toLowerCase();
  if (
    (bodyText.includes("нет в наличии") || bodyText.includes("товар закончился")) &&
    !bodyText.includes("в корзину")
  ) {
    send({ error: "Товар закончился в Л’Этуаль" });
    return;
  }

  let price = null;
  const selectors = [
    '[itemprop="price"]',
    '[data-at-product-price]',
    '[class*="price-current"]',
    '[class*="product-price"] [class*="actual"]',
    '[class*="product-price"]',
  ];

  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const contentAttr = el.getAttribute("content");
    if (contentAttr) {
      const num = parseFloat(contentAttr.replace(",", "."));
      if (Number.isFinite(num) && num > 0) {
        price = Math.round(num * 100);
        break;
      }
    }
    const p = parseRub(el.innerText);
    if (p) {
      price = p;
      break;
    }
  }

  if (!price) {
    const found = [];
    for (const el of document.querySelectorAll("span, div, p, strong")) {
      if (el.closest("s, del, header, footer, nav")) continue;
      if (el.children.length > 0) continue;
      const txt = (el.innerText || "").trim();
      const low = txt.toLowerCase();
      if (
        low.includes("долями") ||
        low.includes("подели") ||
        low.includes("сплит") ||
        low.includes("/мес") ||
        low.includes("балл") ||
        low.includes("бонус")
      ) {
        continue;
      }
      const style = window.getComputedStyle(el);
      if (style.textDecorationLine && style.textDecorationLine.includes("line-through")) {
        continue;
      }
      const p = parseRub(txt);
      if (p) found.push(p);
    }
    if (found.length > 0) {
      price = Math.min(...found);
    }
  }

  if (!price) {
    send({ error: "Не удалось получить цену товара в Л’Этуаль" });
    return;
  }

  send({ name, price, image_url: getImage(), rating: getDomRating() });
})();
"#;

pub struct LetuSession {
    app: AppHandle,
    label: String,
    window: Option<WebviewWindow>,
    rx: Option<mpsc::Receiver<Result<String, String>>>,
}

impl LetuSession {
    pub fn new(app: &AppHandle) -> Self {
        Self {
            app: app.clone(),
            label: format!(
                "letu-parser-{}",
                LETU_WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed)
            ),
            window: None,
            rx: None,
        }
    }

    pub fn fetch_product(&mut self, url: &str) -> Result<ParsedProduct, String> {
        let target_url = normalize_letu_url(url)?;

        if let (Some(win), Some(rx)) = (&self.window, &self.rx) {
            while rx.try_recv().is_ok() {}
            win.navigate(target_url)
                .map_err(|e| format!("Ошибка перехода WebView Л’Этуаль: {e}"))?;
        } else {
            let (tx, rx) = mpsc::channel::<Result<String, String>>();
            let tx_nav = tx.clone();
            let tx_load = tx;

            let win = WebviewWindowBuilder::new(
                &self.app,
                &self.label,
                WebviewUrl::External(target_url),
            )
            .visible(false)
            .inner_size(960.0, 640.0)
            .initialization_script(LETU_INIT_SCRIPT)
            .on_navigation(move |nav_url| {
                if nav_url.host_str() == Some("letu-result.invalid") {
                    if let Some((_, raw)) = nav_url.query_pairs().find(|(k, _)| k == "data") {
                        let _ = tx_nav.send(Ok(raw.into_owned()));
                    }
                    return false;
                }
                true
            })
            .on_page_load(move |window, payload| {
                if let PageLoadEvent::Finished = payload.event() {
                    let is_letu = payload
                        .url()
                        .host_str()
                        .map(|h| h.contains("letu"))
                        .unwrap_or(false);
                    if is_letu {
                        if let Err(e) = window.eval(LETU_PAGE_SCRIPT) {
                            let _ = tx_load.send(Err(format!("Ошибка выполнения JS: {e}")));
                        }
                    }
                }
            })
            .build()
            .map_err(|e| format!("Не удалось открыть WebView Л’Этуаль: {e}"))?;

            self.window = Some(win);
            self.rx = Some(rx);
        }

        let rx = self.rx.as_ref().ok_or("Канал WebView Л’Этуаль не инициализирован")?;
        let deadline = Instant::now() + Duration::from_secs(25);

        let Some(remaining) = deadline.checked_duration_since(Instant::now()) else {
            return Err("Таймаут загрузки страницы Л’Этуаль".into());
        };

        let raw_json = rx
            .recv_timeout(remaining)
            .map_err(|_| "Таймаут загрузки страницы Л’Этуаль (возможно, антибот/VPN)".to_string())??;

        let payload: LetuWebViewPayload = serde_json::from_str(&raw_json)
            .map_err(|e| format!("Ошибка разбора ответа WebView Л’Этуаль: {e}"))?;

        if let Some(err) = payload.error {
            return Err(err);
        }

        let name = payload.name.ok_or("Не удалось получить название товара в Л’Этуаль")?;
        let price = payload.price.ok_or("Не удалось получить цену товара в Л’Этуаль")?;

        let safe_image = payload
            .image_url
            .filter(|img| img.starts_with("https://") && !img.contains("stub-product"));

        let safe_rating = payload
            .rating
            .filter(|&r| r.is_finite() && r > 0.0 && r <= 5.0);

        println!("LETU PARSED: name='{}', price={} копеек", name, price);

        Ok(ParsedProduct {
            name,
            price,
            image_url: safe_image,
            rating: safe_rating,
        })
    }
}

impl Drop for LetuSession {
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
        let mut session = LetuSession::new(&app);
        session.fetch_product(&url)
    })
    .await
    .map_err(|e| format!("Ошибка ожидания парсера Л’Этуаль: {e}"))?
}
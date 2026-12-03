use std::sync::{
    atomic::{AtomicU64, Ordering},
    mpsc,
};
use std::time::Duration;

use serde::Deserialize;
use tauri::{
    webview::PageLoadEvent, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder,
};
use url::Url;

use super::models::ParsedProduct;

static WINDOW_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Deserialize)]
struct WebViewPayload {
    name: Option<String>,
    price: Option<i64>,
    image_url: Option<String>,
    error: Option<String>,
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

pub async fn parse_product(app: &AppHandle, url: &str) -> Result<ParsedProduct, String> {
    let nm_id = extract_nm_id(url)?;
    let target_url: Url = format!("https://www.wildberries.ru/catalog/{nm_id}/detail.aspx")
        .parse()
        .map_err(|e| format!("Ошибка URL: {e}"))?;

    let label = format!("wb-parser-{}", WINDOW_COUNTER.fetch_add(1, Ordering::Relaxed));
    let (tx, rx) = mpsc::channel::<Result<String, String>>();

    let tx_nav = tx.clone();
    let tx_load = tx.clone();

    // Выполняется ДО скриптов WB: перехватывает собственный API-ответ карточки товара
    let init_script = r#"
(function() {
  if (!location.hostname.includes("wildberries")) return;
  if (window.__wbHookInstalled) return;
  window.__wbHookInstalled = true;
  window.__wbCapturedProduct = null;

  const NM_ID = __NM_ID__;

  const tryExtractFromJson = (json) => {
    try {
      if (!json || typeof json !== "object") return;
      const products = json.products || (json.data && json.data.products) || null;
      if (!Array.isArray(products)) return;

      const item = products.find((p) => Number(p.id) === NM_ID);
      if (!item || !item.name) return;

      const prices = (item.sizes || [])
        .map((s) => s && s.price && (s.price.product > 0 ? s.price.product : s.price.basic))
        .filter((p) => typeof p === "number" && p > 0);

      if (prices.length === 0) return;

      const price = Math.min(...prices);
      const name = item.brand && !item.name.toLowerCase().includes(item.brand.toLowerCase())
        ? item.brand + " / " + item.name
        : item.name;

      window.__wbCapturedProduct = { name, price };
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
"#
    .replace("__NM_ID__", &nm_id.to_string());

    // Выполняется после загрузки страницы: ждёт перехваченный JSON или аккуратно читает DOM
    let page_script = r#"
(async function() {
  if (window.__wbParserRunning) return;
  window.__wbParserRunning = true;

  const sendResult = (obj) => {
    const encoded = encodeURIComponent(JSON.stringify(obj));
    window.location.href = "https://wb-result.invalid/?data=" + encoded;
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const getImage = () =>
    document.querySelector('meta[property="og:image"]')?.content ||
    document.querySelector('img[src*="wbbasket.ru"]')?.src ||
    null;

  // Ждём перехвата родного JSON от WB (до ~14 сек)
  for (let i = 0; i < 40; i++) {
    if (window.__wbCapturedProduct) {
      const data = window.__wbCapturedProduct;
      sendResult({ name: data.name, price: data.price, image_url: getImage() });
      return;
    }
    await sleep(350);
  }

  // Запасной вариант по DOM (рейтинг вроде "4,9" игнорируется)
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

    if (document.title && /[а-яА-Яa-zA-Z]{2,}/.test(document.title)) {
      return document.title.replace(/\s*[-–—|].*Wildberries.*$/i, "").trim();
    }
    return null;
  };

  const parseRubPrice = (text) => {
    if (!text) return null;
    const cleaned = text.replace(/\u00a0|\s/g, "");
    const m = cleaned.match(/(\d+(?:[.,]\d{1,2})?)₽/);
    if (!m) return null;
    const num = parseFloat(m[1].replace(",", "."));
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

  for (const sel of priceSelectors) {
    const el = document.querySelector(sel);
    if (el) {
      price = parseRubPrice(el.innerText);
      if (price) break;
    }
  }

  const name = getRealTitle();
  if (!name) {
    sendResult({ error: "Не удалось получить название товара" });
    return;
  }
  if (!price) {
    sendResult({ error: "Не удалось получить цену (возможно, товара нет в наличии)" });
    return;
  }

  sendResult({ name, price, image_url: getImage() });
})();
"#;

    WebviewWindowBuilder::new(app, &label, WebviewUrl::External(target_url))
        .visible(false)
        .inner_size(1280.0, 800.0)
        .initialization_script(init_script)
        .on_navigation(move |nav_url| {
            if nav_url.host_str() == Some("wb-result.invalid") {
                if let Some((_, raw)) = nav_url.query_pairs().find(|(k, _)| k == "data") {
                    let _ = tx_nav.send(Ok(raw.into_owned()));
                }
                return false;
            }
            true
        })
        .on_page_load(move |window, payload| {
            if let PageLoadEvent::Finished = payload.event() {
                if let Err(e) = window.eval(page_script) {
                    let _ = tx_load.send(Err(format!("Ошибка выполнения JS: {e}")));
                }
            }
        })
        .build()
        .map_err(|e| format!("Не удалось открыть WebView: {e}"))?;

    let recv_result = tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(Duration::from_secs(25))
    })
    .await;

    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }

    let raw_json = recv_result
        .map_err(|e| format!("Ошибка ожидания WebView: {e}"))?
        .map_err(|_| "Таймаут загрузки страницы Wildberries (возможно, антибот/капча)".to_string())??;

    let payload: WebViewPayload = serde_json::from_str(&raw_json)
        .map_err(|e| format!("Ошибка разбора ответа WebView: {e}"))?;

    if let Some(err) = payload.error {
        return Err(err);
    }

    let name = payload.name.ok_or("Не удалось получить название товара")?;
    let price = payload.price.ok_or("Не удалось получить цену товара")?;

    println!("WB PARSED: name='{}', price={} копеек", name, price);

    Ok(ParsedProduct {
        name,
        price,
        image_url: payload.image_url,
    })
}
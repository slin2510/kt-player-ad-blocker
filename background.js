(() => {
  const API = typeof browser !== "undefined" ? browser : chrome;

  const URLS = ["<all_urls>"];

  const MAX_BUFFER_BYTES = 3 * 1024 * 1024; // 3MB
  const ADV_REGEX = /adv_[a-z_]+: '[0-9a-zA-Z\/:\-\._% |?=,&]+',/g;
  const DEBUG = true;

  function log(...args) {
    if (!DEBUG) return;
    console.log("[kt-player preroll ad block-scrub]", ...args);
  }

  function getHeader(headers, name) {
    if (!headers) return null;
    const lower = name.toLowerCase();
    for (const h of headers) {
      if (h.name && h.name.toLowerCase() === lower) return h.value || "";
    }
    return null;
  }

  function removeHeader(headers, name) {
    if (!headers) return headers;
    const lower = name.toLowerCase();
    return headers.filter((h) => (h.name || "").toLowerCase() !== lower);
  }

  function isHtmlContentType(contentType) {
    if (!contentType) return false;
    const type = contentType.split(";")[0].trim().toLowerCase();
    return type === "text/html" || type === "application/xhtml+xml";
  }

  function isJavaScriptType(typeAttr) {
    if (!typeAttr) return true;
    const t = typeAttr.trim().toLowerCase();
    if (t === "text/javascript") return true;
    if (t === "application/javascript") return true;
    if (t === "application/ecmascript") return true;
    if (t === "text/ecmascript") return true;
    if (t === "module") return true;
    if (t.includes("javascript")) return true;
    return false;
  }

  function scrubHtmlScripts(htmlText) {
    const docTypeMatch = htmlText.match(/<!doctype[^>]*>/i);
    const docType = docTypeMatch ? docTypeMatch[0] : "";

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlText, "text/html");
    const scripts = doc.querySelectorAll("script");

    for (const el of scripts) {
      if (!isJavaScriptType(el.getAttribute("type"))) continue;
      if (el.src) continue; // Only inline scripts

      const original = el.textContent || "";
      const replaced = original.replace(ADV_REGEX, "");
      if (replaced !== original) el.textContent = replaced;
    }

    return docType + doc.documentElement.outerHTML;
  }

  API.webRequest.onHeadersReceived.addListener(
    (details) => {
      const contentType = getHeader(details.responseHeaders, "content-type");
      if (!isHtmlContentType(contentType)) return;

      log("Intercepting HTML response", details.url, contentType || "(no content-type)");

      details.responseHeaders = removeHeader(details.responseHeaders, "content-length");
      return { responseHeaders: details.responseHeaders };
    },
    { urls: URLS, types: ["main_frame", "sub_frame"] },
    ["blocking", "responseHeaders"]
  );

  API.webRequest.onBeforeRequest.addListener(
    (details) => {
      const filter = API.webRequest.filterResponseData(details.requestId);
      const decoder = new TextDecoder("utf-8");
      const encoder = new TextEncoder();

      let buffer = "";
      let bufferedBytes = 0;
      let aborted = false;

      filter.ondata = (event) => {
        if (aborted) {
          filter.write(event.data);
          return;
        }

        bufferedBytes += event.data.byteLength;
        if (bufferedBytes > MAX_BUFFER_BYTES) {
          aborted = true;
          log("Bypassing large response", details.url, `${bufferedBytes} bytes`);
          filter.write(encoder.encode(buffer));
          buffer = "";
          filter.write(event.data);
          return;
        }

        buffer += decoder.decode(event.data, { stream: true });
      };

      filter.onstop = () => {
        if (aborted) {
          filter.disconnect();
          return;
        }

        buffer += decoder.decode();
        const replaced = scrubHtmlScripts(buffer);
        if (replaced !== buffer) {
          log("Rewrote response", details.url);
        } else {
          log("No changes", details.url);
        }
        filter.write(encoder.encode(replaced));
        filter.disconnect();
      };
    },
    { urls: URLS, types: ["main_frame", "sub_frame"] },
    ["blocking"]
  );
})();

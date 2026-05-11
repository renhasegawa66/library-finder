(() => {
  const LIBRARY_API = "/api/library";
  const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";

  const $ = (id) => document.getElementById(id);
  const statusEl = $("status");
  const resultsEl = $("results");
  const limitSelect = $("limitSelect");

  let map;
  let markersLayer;
  let userMarker;
  let currentLibraries = [];

  function setStatus(text, type = "") {
    statusEl.textContent = text;
    statusEl.className = "status" + (type ? " " + type : "");
  }

  function initMap() {
    map = L.map("map", { zoomControl: true }).setView([35.681236, 139.767125], 13);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    markersLayer = L.layerGroup().addTo(map);
  }

  async function searchLibrariesByGeocode(lng, lat, limit) {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng), limit: String(limit) });
    const res = await fetch(`${LIBRARY_API}?${params}`);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error((data && data.error) || `図書館検索に失敗しました (${res.status})`);
    }
    if (!Array.isArray(data)) throw new Error("予期しないレスポンス形式");
    return data;
  }

  async function geocodeAddress(query) {
    const params = new URLSearchParams({
      q: query,
      format: "json",
      limit: "1",
      countrycodes: "jp",
      "accept-language": "ja",
    });
    const res = await fetch(`${NOMINATIM_URL}?${params}`, {
      headers: { "Accept": "application/json" },
    });
    if (!res.ok) throw new Error(`住所検索に失敗しました (${res.status})`);
    const arr = await res.json();
    if (!arr.length) throw new Error("住所が見つかりませんでした");
    return { lat: parseFloat(arr[0].lat), lng: parseFloat(arr[0].lon), display: arr[0].display_name };
  }

  function categoryLabel(cat) {
    return {
      SMALL: "小規模", MEDIUM: "中規模", LARGE: "大規模",
      UNIV: "大学", SPECIAL: "専門", BM: "移動図書館",
    }[cat] || cat || "";
  }

  function renderLibraries(libs, center) {
    currentLibraries = libs;
    markersLayer.clearLayers();
    if (userMarker) userMarker.remove();

    if (center) {
      userMarker = L.circleMarker([center.lat, center.lng], {
        radius: 8, color: "#dc2626", fillColor: "#fca5a5", fillOpacity: 0.9, weight: 2,
      }).addTo(map).bindPopup("検索の中心地点");
    }

    if (!libs.length) {
      resultsEl.innerHTML = `<div class="empty-state"><p>近くに図書館が見つかりませんでした。<br>検索範囲を広げるか、別の地点でお試しください。</p></div>`;
      if (center) map.setView([center.lat, center.lng], 13);
      return;
    }

    const bounds = [];
    if (center) bounds.push([center.lat, center.lng]);

    const cards = libs.map((lib, idx) => {
      const [lng, lat] = (lib.geocode || "").split(",").map(parseFloat);
      const hasGeo = Number.isFinite(lat) && Number.isFinite(lng);
      const distance = lib.distance != null ? `${Number(lib.distance).toFixed(2)} km` : "";
      const catLabel = categoryLabel(lib.category);

      if (hasGeo) {
        bounds.push([lat, lng]);
        const marker = L.marker([lat, lng]).addTo(markersLayer);
        marker.bindPopup(`
          <div class="popup-content">
            <strong>${escapeHtml(lib.formal || lib.short || "")}</strong><br>
            ${escapeHtml(lib.address || "")}<br>
            ${lib.tel ? `📞 ${escapeHtml(lib.tel)}<br>` : ""}
            ${distance ? `📏 ${distance}<br>` : ""}
            ${lib.url_pc ? `<a href="${escapeAttr(lib.url_pc)}" target="_blank" rel="noopener">公式サイト</a>` : ""}
          </div>
        `);
        marker.on("click", () => highlightCard(idx));
        lib._marker = marker;
      }

      return `
        <article class="library-card" data-idx="${idx}">
          <div class="lib-header">
            <div>
              <span class="lib-name">${escapeHtml(lib.formal || lib.short || "(名称不明)")}</span>
              ${catLabel ? `<span class="lib-category ${escapeAttr(lib.category || "")}">${escapeHtml(catLabel)}</span>` : ""}
            </div>
            ${distance ? `<span class="lib-distance">${distance}</span>` : ""}
          </div>
          ${lib.address ? `<div class="lib-address">${escapeHtml(lib.address)}</div>` : ""}
          ${lib.tel ? `<div class="lib-tel">📞 <a href="tel:${escapeAttr(lib.tel)}">${escapeHtml(lib.tel)}</a></div>` : ""}
          <div class="lib-link">
            ${lib.url_pc ? `<a href="${escapeAttr(lib.url_pc)}" target="_blank" rel="noopener">🌐 公式サイト</a> ` : ""}
            <a href="https://calil.jp/library/${escapeAttr(lib.libid || "")}" target="_blank" rel="noopener">📖 カーリルで見る</a>
          </div>
        </article>
      `;
    }).join("");

    resultsEl.innerHTML = cards;
    resultsEl.querySelectorAll(".library-card").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = parseInt(el.dataset.idx, 10);
        highlightCard(idx);
        const lib = currentLibraries[idx];
        if (lib && lib._marker) {
          map.setView(lib._marker.getLatLng(), 15);
          lib._marker.openPopup();
        }
      });
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    } else if (center) {
      map.setView([center.lat, center.lng], 13);
    }
  }

  function highlightCard(idx) {
    resultsEl.querySelectorAll(".library-card").forEach((el, i) => {
      el.classList.toggle("active", i === idx);
      if (i === idx) el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }
  function escapeAttr(s) { return escapeHtml(s); }

  async function searchAt(lat, lng, label) {
    const limit = parseInt(limitSelect.value, 10) || 10;
    setStatus(`${label}付近の図書館を検索中...`, "loading");
    try {
      const libs = await searchLibrariesByGeocode(lng, lat, limit);
      renderLibraries(libs, { lat, lng });
      setStatus(`${label}付近で ${libs.length} 件の図書館が見つかりました`);
    } catch (err) {
      console.error(err);
      setStatus(`エラー: ${err.message}`, "error");
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setStatus("このブラウザは位置情報に対応していません", "error");
      return;
    }
    setStatus("現在地を取得中...", "loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        searchAt(lat, lng, "現在地");
      },
      (err) => {
        const msg = {
          1: "位置情報の利用が拒否されました。住所入力で検索してください。",
          2: "位置情報を取得できませんでした。",
          3: "位置情報の取得がタイムアウトしました。",
        }[err.code] || err.message;
        setStatus(msg, "error");
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function searchByAddress(query) {
    if (!query.trim()) return;
    setStatus("住所を検索中...", "loading");
    try {
      const { lat, lng, display } = await geocodeAddress(query);
      await searchAt(lat, lng, display.split(",")[0] || query);
    } catch (err) {
      setStatus(`エラー: ${err.message}`, "error");
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initMap();
    $("useCurrentLocation").addEventListener("click", useCurrentLocation);
    $("addressForm").addEventListener("submit", (e) => {
      e.preventDefault();
      searchByAddress($("addressInput").value);
    });
  });
})();

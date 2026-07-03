/* ════════════════════════════════════
   VIDEO EMBEDS
   Solo se usa en index.html
════════════════════════════════════ */
async function buildEmbed(url) {
    const ttMatch = url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/);
    if (ttMatch) {
        try {
            const res = await fetch(`/.netlify/functions/tiktok-oembed?url=${encodeURIComponent(url)}`);
            const data = await res.json();
            return `<a class="tt-wrap" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
                <img class="tt-thumb" src="${data.thumbnail_url}" alt="${esc(data.title || "")}" loading="lazy">
                <div class="tt-play">▶</div>
                <div class="tt-caption">${esc(data.title || "")}</div>
            </a>`;
        } catch (err) {
            console.error("oEmbed error:", err);
        }
    }

    let icon = "🔗";
    if (/youtube\.com|youtu\.be/.test(url)) icon = "▶";
    if (/instagram\.com/.test(url)) icon = "📸";
    if (/twitter\.com|x\.com/.test(url)) icon = "🐦";

    return `<a class="link-card" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
                <div class="link-icon">${icon}</div>
                <span>${esc(url)}</span>
            </a>`;
}

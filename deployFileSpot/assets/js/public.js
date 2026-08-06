/* ════════════════════════════════════
   PUBLIC SITE LOGIC
   Requiere: supabase-client.js, utils.js, embeds.js
════════════════════════════════════ */

let _files = [];
let _currentGallery = [];
let _currentGalleryIdx = 0;
let currentDetailId = null;

/* RENDER PUBLIC GRID */
async function renderGrid() {
    const grid = document.getElementById("files-grid");
    const { data: files, error } = await sb.from("files").select("*").order("created_at", { ascending: false });

    if (error) {
        console.error(error);
        grid.innerHTML = `
        <div class="empty-state">
            <h3>Error al cargar archivos</h3>
            <p>Intenta recargar la página</p>
        </div>`;
        return;
    }

    _files = files;

    if (!files.length) {
        grid.innerHTML = `
        <div class="empty-state">
            <img class="empty-icon" src="assets/img/empty.webp" alt="No hay archivos"/>
            <h3>No hay archivos aún</h3>
            <p>El administrador puede subir archivos desde el panel de admin</p>
        </div>`;
        return;
    }

    grid.innerHTML = files.map((f) => renderCard(f)).join("");
}

function renderCard(f) {
    return `
        <div class="file-card" onclick="openDetail('${f.id}')">
        <div class="card-banner" style="background-image:url('${f.bg_url || f.cover_url}')">
            <div class="card-stats-overlay" onclick="event.stopPropagation()">
                <button onclick="handleReaction('${f.id}', 'like')">👍 <span id="grid-likes-${f.id}">${f.likes || 0}</span></button>
                <button onclick="handleReaction('${f.id}', 'dislike')">👎 <span id="grid-dislikes-${f.id}">${f.dislikes || 0}</span></button>
                <span>⬇ <span id="grid-downloads-${f.id}">${f.downloads || 0}</span></span>
            </div>
        </div>
        <div class="card-body">
            <img class="card-thumb" src="${f.cover_url}" alt="" loading="lazy">
            <div class="card-meta">
            <h3>${esc(f.name)}</h3>
            <p>${esc(f.description)}</p>
            ${f.links?.length ? `<span class="card-badge">▶ ${f.links.length} video${f.links.length > 1 ? "s" : ""}</span>` : ""}
            </div>
        </div>
        </div>
    `;
}

/* DETAIL VIEW */
async function openDetail(id) {
    const f = _files.find((x) => x.id === id);
    if (!f) return;

    currentDetailId = id;

    document.getElementById("d-bg").src = f.bg_url || f.cover_url;
    document.getElementById("d-cover").src = f.cover_url;
    document.getElementById("d-title").textContent = f.name;
    document.getElementById("d-desc").textContent = f.description || "";

    document.getElementById("d-dl-btn").onclick = () => downloadFile(f);
    document.getElementById("d-dl-count").textContent = `${f.downloads || 0} descargas`;
    updateDownloadButton(f); // por si ya estaba en cooldown de una descarga previa
    document.getElementById("d-likes").textContent = f.likes || 0;
    document.getElementById("d-dislikes").textContent = f.dislikes || 0;

    // Preguntamos al backend si esta IP ya reaccionó, para pintar el botón activo
    document.getElementById("d-like-btn").classList.remove("active-like");
    document.getElementById("d-dislike-btn").classList.remove("active-dislike");
    try {
        const res = await fetch(`/.netlify/functions/react?file_id=${id}`);
        const { userReaction } = await res.json();
        if (userReaction === "like") document.getElementById("d-like-btn").classList.add("active-like");
        if (userReaction === "dislike") document.getElementById("d-dislike-btn").classList.add("active-dislike");
    } catch (err) {
        console.error("No se pudo consultar la reacción:", err);
    }

    const gsec = document.getElementById("d-gallery-sec");
    const ggrid = document.getElementById("d-gallery");
    const gwrap = document.getElementById("d-gallery-wrap");
    const gmore = document.getElementById("d-gallery-more");
    const GALLERY_COLLAPSE_THRESHOLD = 6;

    if (f.gallery?.length) {
        gsec.style.display = "";
        _currentGallery = f.gallery;
        ggrid.innerHTML = f.gallery
            .map(
                (url, i) =>
                    `<img class="gallery-thumb" src="${url}" alt="Vista previa ${i + 1}" loading="lazy" onclick="openLightbox(${i})">`,
            )
            .join("");

        const shouldCollapse = f.gallery.length > GALLERY_COLLAPSE_THRESHOLD;
        gwrap.classList.toggle("collapsed", shouldCollapse);
        if (shouldCollapse) {
            gmore.style.display = "inline-flex";
            gmore.textContent = `Ver las ${f.gallery.length} capturas`;
            gmore.onclick = () => {
                gwrap.classList.remove("collapsed");
                gmore.style.display = "none";
            };
        } else {
            gmore.style.display = "none";
        }
    } else {
        gsec.style.display = "none";
        gwrap.classList.remove("collapsed");
        gmore.style.display = "none";
        _currentGallery = [];
    }

    const vsec = document.getElementById("d-videos-sec");
    const vgrid = document.getElementById("d-videos");
    if (f.links?.length) {
        vsec.style.display = "";
        vgrid.innerHTML = `<div class="empty-state" style="padding:24px;">Cargando videos…</div>`;
        const embeds = await Promise.all(f.links.map(buildEmbed));
        vgrid.innerHTML = embeds.join("");
    } else {
        vsec.style.display = "none";
    }

    document.getElementById("detail-overlay").classList.remove("hidden");
    window.scrollTo(0, 0);
}

function closeDetail() {
    document.getElementById("detail-overlay").classList.add("hidden");
    clearInterval(_cooldownInterval);
}

/* ── Reacciones ── */
async function handleReaction(fileId, reaction) {
    try {
        const res = await fetch("/.netlify/functions/react", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_id: fileId, reaction }),
        });
        if (!res.ok) throw new Error("Fallo la reacción");
        const { likes, dislikes, userReaction } = await res.json();

        // Actualiza la copia local para que el grid y el detalle queden sincronizados
        const f = _files.find((x) => x.id === fileId);
        if (f) {
            f.likes = likes;
            f.dislikes = dislikes;
        }

        const gridLikes = document.getElementById(`grid-likes-${fileId}`);
        const gridDislikes = document.getElementById(`grid-dislikes-${fileId}`);
        if (gridLikes) gridLikes.textContent = likes;
        if (gridDislikes) gridDislikes.textContent = dislikes;

        if (currentDetailId === fileId) {
            document.getElementById("d-likes").textContent = likes;
            document.getElementById("d-dislikes").textContent = dislikes;
            document.getElementById("d-like-btn").classList.toggle("active-like", userReaction === "like");
            document.getElementById("d-dislike-btn").classList.toggle("active-dislike", userReaction === "dislike");
        }
    } catch (err) {
        console.error(err);
        showToast("Error al reaccionar", "error");
    }
}

/* ── Lightbox de galería ── */
function openLightbox(i) {
    if (!_currentGallery.length) return;
    _currentGalleryIdx = i;
    document.getElementById("lightbox-img").src = _currentGallery[i];
    document.getElementById("lightbox-overlay").classList.remove("hidden");
}
function closeLightbox() {
    document.getElementById("lightbox-overlay").classList.add("hidden");
}
function lightboxNav(delta) {
    if (!_currentGallery.length) return;
    _currentGalleryIdx = (_currentGalleryIdx + delta + _currentGallery.length) % _currentGallery.length;
    document.getElementById("lightbox-img").src = _currentGallery[_currentGalleryIdx];
}

document.addEventListener("keydown", (e) => {
    const lightboxOpen = !document.getElementById("lightbox-overlay").classList.contains("hidden");
    if (lightboxOpen) {
        if (e.key === "Escape") closeLightbox();
        if (e.key === "ArrowLeft") lightboxNav(-1);
        if (e.key === "ArrowRight") lightboxNav(1);
        return;
    }
    if (e.key === "Escape") closeDetail();
});

// Descarga con cooldown para evitar spam de descargas
const DOWNLOAD_COOLDOWN_MS = 15000; // 15s
let _cooldownInterval = null;

function getCooldownRemaining(fileId) {
    const end = parseInt(localStorage.getItem(`vels_dl_cooldown_${fileId}`) || "0", 10);
    return Math.max(0, end - Date.now());
}

function startCooldown(fileId) {
    localStorage.setItem(`vels_dl_cooldown_${fileId}`, String(Date.now() + DOWNLOAD_COOLDOWN_MS));
}

/* Pinta el botón según si hay cooldown activo, y lo va actualizando cada segundo */
function updateDownloadButton(f) {
    const btn = document.getElementById("d-dl-btn");
    if (!btn || currentDetailId !== f.id) return;

    clearInterval(_cooldownInterval);

    const tick = () => {
        const remaining = getCooldownRemaining(f.id);
        if (remaining <= 0) {
            clearInterval(_cooldownInterval);
            btn.disabled = false;
            btn.classList.remove("btn-cooldown");
            btn.innerHTML = "⬇ Descargar";
        } else {
            btn.disabled = true;
            btn.classList.add("btn-cooldown");
            btn.innerHTML = `⏳ Espera ${Math.ceil(remaining / 1000)}s`;
        }
    };

    tick();
    _cooldownInterval = setInterval(tick, 1000);
}

/* ── Download ── */
async function downloadFile(f) {
    const remaining = getCooldownRemaining(f.id);
    if (remaining > 0) {
        showToast(`Espera ${Math.ceil(remaining / 1000)}s antes de volver a descargar`, "error");
        return;
    }

    const btn = document.getElementById("d-dl-btn");
    if (btn) {
        btn.disabled = true;
        btn.classList.add("btn-loading");
        btn.innerHTML = `<span class="btn-spinner"></span> Preparando…`;
    }

    try {
        const res = await fetch(f.file_url);
        if (!res.ok) throw new Error("No se pudo descargar el archivo");
        const blob = await res.blob();

        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = f.file_name || f.name.replace(/[^a-zA-Z0-9_-]/g, "_") + ".zip";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 3000);

        showToast("Descarga iniciada");

        const { data: newCount, error } = await sb.rpc("increment_downloads", { p_file_id: f.id });
        if (!error) {
            f.downloads = newCount;
            document.getElementById("d-dl-count").textContent = `${newCount} descargas`;
            const gridDownloads = document.getElementById(`grid-downloads-${f.id}`);
            if (gridDownloads) gridDownloads.textContent = newCount;
        }

        startCooldown(f.id);
    } catch (err) {
        console.error(err);
        showToast("Error al descargar", "error");
    } finally {
        btn?.classList.remove("btn-loading");
        updateDownloadButton(f); // repinta: si hubo éxito entra en cooldown, si falló vuelve a "Descargar"
    }
}

/* ── INIT ── */
renderGrid();

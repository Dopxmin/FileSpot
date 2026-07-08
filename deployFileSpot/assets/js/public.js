/* ════════════════════════════════════
   PUBLIC SITE LOGIC
   Requiere: supabase-client.js, utils.js, embeds.js
════════════════════════════════════ */

let _files = [];
let _currentGallery = [];
let _currentGalleryIdx = 0;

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

    grid.innerHTML = files
        .map(
            (f) => `
            <div class="file-card" onclick="openDetail('${f.id}')">
            <img class="card-banner" src="${f.bg_url || f.cover_url}" alt="${esc(f.name)}" loading="lazy">
            <div class="card-body">
                <img class="card-thumb" src="${f.cover_url}" alt="" loading="lazy">
                <div class="card-meta">
                <h3>${esc(f.name)}</h3>
                <p>${esc(f.description)}</p>
                ${
                    f.links?.length
                        ? `<span class="card-badge">▶ ${f.links.length} video${f.links.length > 1 ? "s" : ""}</span>`
                        : ""
                }
                </div>
            </div>
            </div>
        `,
        )
        .join("");
}

/* DETAIL VIEW */
async function openDetail(id) {
    const f = _files.find((x) => x.id === id);
    if (!f) return;

    document.getElementById("d-bg").src = f.bg_url || f.cover_url;
    document.getElementById("d-cover").src = f.cover_url;
    document.getElementById("d-title").textContent = f.name;
    document.getElementById("d-desc").textContent = f.description || "";

    document.getElementById("d-dl-btn").onclick = () => downloadFile(f);

    const gsec = document.getElementById("d-gallery-sec");
    const ggrid = document.getElementById("d-gallery");
    const gwrap = document.getElementById("d-gallery-wrap");
    const gmore = document.getElementById("d-gallery-more");
    const GALLERY_COLLAPSE_THRESHOLD = 6; // a partir de 2 filas completas, degrada el resto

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

/* ── Download ZIP — se descarga como blob para forzar el nombre correcto,
   ya que el atributo `download` del navegador se ignora en links cross-origin ── */
async function downloadFile(f) {
    try {
        showToast("Preparando descarga…");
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
    } catch (err) {
        console.error(err);
        showToast("Error al descargar", "error");
    }
}

/* ── INIT ── */
renderGrid();

/* ════════════════════════════════════
   ADMIN PANEL LOGIC
   Requiere: supabase-client.js, utils.js, storage-uploads.js
════════════════════════════════════ */

let _editingId = null;
let _currentUser = null;

/* _galleryState: array ordenado de items de galería.
   Cada item: { url: string|null, file: File|null, preview: string } 
   - url presente = imagen ya subida (viene de la BD)
   - file presente = imagen nueva pendiente de subir */
let _galleryState = [];
let _dragSrcIdx = null;

/* ── AUTH ── */
async function checkAuth() {
    const { data } = await sb.auth.getSession();
    if (data.session) {
        _currentUser = data.session.user;
        showDashboard();
    }
}

async function checkPw() {
    const email = document.getElementById("email-input").value.trim();
    const pw = document.getElementById("pw-input").value;
    const card = document.getElementById("auth-card");
    const err = document.getElementById("pw-error");
    const btn = document.getElementById("login-btn");

    if (!email || !pw) {
        err.textContent = "Completa correo y contraseña";
        return;
    }

    btn.disabled = true;
    btn.textContent = "Entrando…";

    const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });

    btn.disabled = false;
    btn.textContent = "Entrar";

    if (error) {
        err.textContent = "Credenciales incorrectas";
        card.classList.remove("shake");
        void card.offsetWidth;
        card.classList.add("shake");
        setTimeout(() => card.classList.remove("shake"), 400);
        return;
    }

    _currentUser = data.user;
    document.getElementById("pw-input").value = "";
    err.textContent = "";
    showDashboard();
}

function showDashboard() {
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("dashboard").classList.remove("hidden");
    document.getElementById("header-email").textContent = _currentUser?.email || "Panel Admin";
    renderAdmin();
}

async function logout() {
    await sb.auth.signOut();
    _currentUser = null;
    document.getElementById("dashboard").classList.add("hidden");
    document.getElementById("auth-screen").classList.remove("hidden");
    document.getElementById("email-input").value = "";
    document.getElementById("pw-input").value = "";
    document.getElementById("pw-error").textContent = "";
}

/* ── ADMIN FILE LIST ── */
async function renderAdmin() {
    const list = document.getElementById("admin-list");
    const { data: files, error } = await sb.from("files").select("*").order("created_at", { ascending: false });

    if (error) {
        showToast("Error al cargar archivos", "error");
        console.error(error);
        return;
    }

    if (!files.length) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">📂</div>
                <h3>Sin archivos</h3>
                <p>Sube tu primer archivo con el botón de arriba</p>
            </div>`;
        return;
    }

    list.innerHTML = files
        .map(
            (f) => `
            <div class="admin-file-item" onclick="editFile('${f.id}')">
            <img class="admin-file-thumb" src="${f.cover_url}" alt="">
            <div class="admin-file-info">
                <h4>${esc(f.name)}</h4>
                <p>
                ${f.links?.length || 0} enlace(s) &nbsp;·&nbsp;
                ${f.gallery?.length || 0} imagen(es) &nbsp;·&nbsp;
                ${new Date(f.created_at).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" })}
                </p>
            </div>
            <button class="btn btn-danger btn-sm" onclick="event.stopPropagation(); deleteFile('${f.id}')">Eliminar</button>
            </div>
        `,
        )
        .join("");
}

/* extrae el path dentro del bucket a partir de una URL pública */
function pathFromPublicUrl(url, bucket) {
    if (!url) return null;
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(url.slice(idx + marker.length));
}

async function deleteFile(id) {
    if (!confirm("¿Eliminar este archivo permanentemente? Esta acción no se puede deshacer.")) return;

    const { data: file } = await sb.from("files").select("*").eq("id", id).single();

    const removals = [];
    const filePath = pathFromPublicUrl(file?.file_url, BUCKET_FILES);
    const coverPath = pathFromPublicUrl(file?.cover_url, BUCKET_IMAGES);
    const bgPath = pathFromPublicUrl(file?.bg_url, BUCKET_IMAGES);
    if (filePath) removals.push(sb.storage.from(BUCKET_FILES).remove([filePath]));
    if (coverPath) removals.push(sb.storage.from(BUCKET_IMAGES).remove([coverPath]));
    if (bgPath && bgPath !== coverPath) removals.push(sb.storage.from(BUCKET_IMAGES).remove([bgPath]));

    (file?.gallery || []).forEach((url) => {
        const p = pathFromPublicUrl(url, BUCKET_IMAGES);
        if (p && p !== coverPath && p !== bgPath) removals.push(sb.storage.from(BUCKET_IMAGES).remove([p]));
    });

    await Promise.allSettled(removals);

    const { error } = await sb.from("files").delete().eq("id", id);
    if (error) {
        showToast("Error al eliminar", "error");
        console.error(error);
        return;
    }

    renderAdmin();
    showToast("Archivo eliminado");
}

/* ── GALERÍA (drag & drop) ── */
function resetGalleryState(existingUrls = []) {
    // libera blobs de previews que ya no se usan
    _galleryState.forEach((it) => {
        if (it.file && it.preview) URL.revokeObjectURL(it.preview);
    });
    _galleryState = existingUrls.map((url) => ({ url, file: null, preview: url }));
    renderGalleryList();
}

function onGalleryFilesAdded(fileList) {
    [...fileList].forEach((file) => {
        _galleryState.push({ url: null, file, preview: URL.createObjectURL(file) });
    });
    renderGalleryList();
}

function removeGalleryItem(i) {
    const it = _galleryState[i];
    if (it.file && it.preview) URL.revokeObjectURL(it.preview);
    _galleryState.splice(i, 1);
    renderGalleryList();
}

function renderGalleryList() {
    const wrap = document.getElementById("gallery-list");
    if (!_galleryState.length) {
        wrap.innerHTML = "";
        return;
    }
    wrap.innerHTML = _galleryState
        .map(
            (it, i) => `
            <div class="gallery-item" draggable="true" data-idx="${i}"
                ondragstart="galleryDragStart(event)"
                ondragover="galleryDragOver(event)"
                ondrop="galleryDrop(event)"
                ondragend="galleryDragEnd(event)">
                <img src="${it.preview}" alt="">
                <button type="button" class="gallery-item-rm" onclick="event.stopPropagation(); removeGalleryItem(${i})" title="Quitar">×</button>
            </div>`,
        )
        .join("");
}

function galleryDragStart(e) {
    _dragSrcIdx = +e.currentTarget.dataset.idx;
    e.currentTarget.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
}
function galleryDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
}
function galleryDrop(e) {
    e.preventDefault();
    const targetIdx = +e.currentTarget.dataset.idx;
    if (_dragSrcIdx === null || _dragSrcIdx === targetIdx) return;
    const moved = _galleryState.splice(_dragSrcIdx, 1)[0];
    _galleryState.splice(targetIdx, 0, moved);
    _dragSrcIdx = null;
    renderGalleryList();
}
function galleryDragEnd(e) {
    e.currentTarget.classList.remove("dragging");
}

/* ── UPLOAD/EDIT MODAL ── */
function openModal(file = null) {
    _editingId = file ? file.id : null;

    document.getElementById("f-name").value = file ? file.name : "";
    document.getElementById("f-desc").value = file ? file.description || "" : "";

    ["f-zip", "f-cover", "f-bg", "f-gallery"].forEach((id) => (document.getElementById(id).value = ""));
    document.getElementById("zip-name").textContent = file
        ? file.file_name + " (actual, sube uno nuevo para reemplazar)"
        : "";
    document.getElementById("cover-name").textContent = file ? "Imagen actual (sube una nueva para reemplazar)" : "";
    document.getElementById("bg-name").textContent =
        file && file.bg_url ? "Imagen actual (sube una nueva para reemplazar)" : "";

    const prevCover = document.getElementById("prev-cover");
    const prevBg = document.getElementById("prev-bg");
    if (file) {
        prevCover.src = file.cover_url;
        prevCover.style.display = "block";
        prevBg.src = file.bg_url || file.cover_url;
        prevBg.style.display = "block";
    } else {
        prevCover.src = "";
        prevCover.style.display = "none";
        prevBg.src = "";
        prevBg.style.display = "none";
    }

    resetGalleryState(file?.gallery || []);

    const linksContainer = document.getElementById("links-container");
    const links = file && file.links && file.links.length ? file.links : [""];
    linksContainer.innerHTML = links
        .map(
            (url) => `
            <div class="link-row">
            <input class="form-input" type="text" placeholder="https://www.tiktok.com/@usuario/video/..." value="${esc(url)}">
            <button class="btn-rm-link" onclick="removeLink(this)" title="Quitar enlace">×</button>
            </div>`,
        )
        .join("");

    const btn = document.getElementById("upload-btn");
    btn.disabled = false;
    btn.classList.remove("uploading");
    btn.style.removeProperty("--upload-progress");
    btn.textContent = file ? "Guardar cambios" : "Subir archivo";
    document.querySelector(".modal-title").textContent = file ? "Editar Archivo" : "Subir Archivo";

    document.getElementById("modal-overlay").classList.add("active");
}

async function editFile(id) {
    const { data: file, error } = await sb.from("files").select("*").eq("id", id).single();
    if (error || !file) return;
    openModal(file);
}

function closeModal() {
    document.getElementById("modal-overlay").classList.remove("active");
}

document.getElementById("modal-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeModal();
});

function onFileChange(inputId, nameId) {
    const f = document.getElementById(inputId).files[0];
    document.getElementById(nameId).textContent = f ? f.name : "";
}

function previewImg(inputId, previewId) {
    const f = document.getElementById(inputId).files[0];
    if (!f) return;
    const prev = document.getElementById(previewId);
    if (prev.src && prev.src.startsWith("blob:")) URL.revokeObjectURL(prev.src);
    prev.src = URL.createObjectURL(f);
    prev.style.display = "block";
}

function addLink() {
    const row = document.createElement("div");
    row.className = "link-row";
    row.innerHTML = `
        <input class="form-input" type="text" placeholder="https://www.tiktok.com/@usuario/video/...">
        <button class="btn-rm-link" onclick="removeLink(this)" title="Quitar enlace">×</button>`;
    document.getElementById("links-container").appendChild(row);
}

function removeLink(btn) {
    const container = document.getElementById("links-container");
    const row = btn.closest(".link-row");
    if (container.children.length <= 1) {
        row.querySelector("input").value = "";
    } else {
        row.remove();
    }
}

/* ── Barra de progreso del botón ── */
function setUploadProgress(btn, pct, label = "Subiendo") {
    const clamped = Math.max(0, Math.min(100, pct));
    btn.style.setProperty("--upload-progress", clamped + "%");
    btn.textContent = `${label}… ${Math.round(clamped)}%`;
}

/* ── Submit (crear o editar) ── */
async function doUpload() {
    const name = document.getElementById("f-name").value.trim();
    const description = document.getElementById("f-desc").value.trim();
    const zip = document.getElementById("f-zip").files[0];
    const cover = document.getElementById("f-cover").files[0];
    const bg = document.getElementById("f-bg").files[0];

    const isEdit = !!_editingId;
    let existing = null;
    if (isEdit) {
        const { data } = await sb.from("files").select("*").eq("id", _editingId).single();
        existing = data;
    }

    if (!name) {
        showToast("Escribe el nombre del archivo", "error");
        return;
    }
    if (!isEdit && !zip) {
        showToast("Selecciona un archivo .zip", "error");
        return;
    }
    if (!isEdit && !cover) {
        showToast("Selecciona la imagen de portada", "error");
        return;
    }

    const links = [...document.querySelectorAll("#links-container .link-row input")]
        .map((i) => i.value.trim())
        .filter(Boolean);

    const btn = document.getElementById("upload-btn");
    btn.disabled = true;
    btn.classList.add("uploading");
    setUploadProgress(btn, 0);
    showToast("Subiendo archivos…");

    try {
        const wrappedZip = zip ? await wrapZipWithName(zip, name) : null;

        /* ── arma la lista de tareas de subida para ponderar el progreso por tamaño ── */
        const tasks = [];
        if (wrappedZip) tasks.push({ type: "zip", file: wrappedZip });
        if (cover) tasks.push({ type: "cover", file: cover });
        if (bg) tasks.push({ type: "bg", file: bg });
        _galleryState.forEach((it, idx) => {
            if (it.file) tasks.push({ type: "gallery", file: it.file, idx });
        });

        const totalBytes = tasks.reduce((s, t) => s + t.file.size, 0) || 1;
        const loadedByTask = tasks.map(() => 0);

        const updateOverall = () => {
            const loaded = loadedByTask.reduce((a, b) => a + b, 0);
            setUploadProgress(btn, (loaded / totalBytes) * 100);
        };

        const results = await Promise.all(
            tasks.map((t, i) => {
                const onProgress = (loaded) => {
                    loadedByTask[i] = loaded;
                    updateOverall();
                };
                const uploadFn =
                    t.type === "zip"
                        ? uploadZipToR2(t.file, onProgress)
                        : uploadToBucket(BUCKET_IMAGES, t.file, onProgress);
                return uploadFn.then((url) => ({ ...t, url }));
            }),
        );

        const fileUrl = results.find((r) => r.type === "zip")?.url || null;
        const coverUrl = results.find((r) => r.type === "cover")?.url || null;
        const bgUrl = results.find((r) => r.type === "bg")?.url || null;
        const galleryResults = results.filter((r) => r.type === "gallery");

        /* reconstruye la galería final respetando el orden definido en _galleryState */
        const finalGallery = _galleryState
            .map((it, idx) => {
                if (it.url) return it.url;
                const uploaded = galleryResults.find((r) => r.idx === idx);
                return uploaded ? uploaded.url : null;
            })
            .filter(Boolean);

        const record = {
            name,
            description,
            file_name: wrappedZip ? wrappedZip.name : existing.file_name,
            file_url: fileUrl || existing.file_url,
            cover_url: coverUrl || existing.cover_url,
            bg_url: bgUrl || (existing ? existing.bg_url : null) || coverUrl || existing?.cover_url,
            gallery: finalGallery,
            links,
            updated_at: new Date().toISOString(),
        };

        let error;
        if (isEdit) {
            ({ error } = await sb.from("files").update(record).eq("id", _editingId));
        } else {
            ({ error } = await sb.from("files").insert(record));
        }

        if (error) throw error;

        setUploadProgress(btn, 100, "Listo");
        closeModal();
        renderAdmin();
        showToast(isEdit ? "¡Cambios guardados!" : "¡Archivo subido correctamente!", "success");
    } catch (err) {
        console.error("Upload error:", err);
        showToast("Error al guardar el archivo", "error");
        btn.disabled = false;
        btn.classList.remove("uploading");
        btn.style.removeProperty("--upload-progress");
        btn.textContent = isEdit ? "Guardar cambios" : "Subir archivo";
    }
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

/* ── INIT ── */
checkAuth();

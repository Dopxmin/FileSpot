/* ════════════════════════════════════
   ADMIN PANEL LOGIC
   Requiere: supabase-client.js, utils.js, storage-uploads.js
════════════════════════════════════ */

let _editingId = null;
let _currentUser = null;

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

/* ── UPLOAD/EDIT MODAL ── */
function openModal(file = null) {
    _editingId = file ? file.id : null;

    document.getElementById("f-name").value = file ? file.name : "";
    document.getElementById("f-desc").value = file ? file.description || "" : "";

    ["f-zip", "f-cover", "f-bg"].forEach((id) => (document.getElementById(id).value = ""));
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

    document.getElementById("upload-btn").disabled = false;
    document.getElementById("upload-btn").textContent = file ? "Guardar cambios" : "Subir archivo";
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
    btn.textContent = "Subiendo…";
    showToast("Subiendo archivos…");

    try {
        const wrappedZip = zip ? await wrapZipWithName(zip, name) : null;

        const [fileUrl, coverUrl, bgUrl] = await Promise.all([
            wrappedZip ? uploadZipToR2(wrappedZip) : Promise.resolve(null),
            cover ? uploadToBucket(BUCKET_IMAGES, cover) : Promise.resolve(null),
            bg ? uploadToBucket(BUCKET_IMAGES, bg) : Promise.resolve(null),
        ]);

        const record = {
            name,
            description,
            file_name: wrappedZip ? wrappedZip.name : existing.file_name,
            file_url: fileUrl || existing.file_url,
            cover_url: coverUrl || existing.cover_url,
            bg_url: bgUrl || (existing ? existing.bg_url : null) || coverUrl || existing?.cover_url,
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

        closeModal();
        renderAdmin();
        showToast(isEdit ? "¡Cambios guardados!" : "¡Archivo subido correctamente!", "success");
    } catch (err) {
        console.error("Upload error:", err);
        showToast("Error al guardar el archivo", "error");
        btn.disabled = false;
        btn.textContent = isEdit ? "Guardar cambios" : "Subir archivo";
    }
}

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
});

/* ── INIT ── */
checkAuth();

/* ════════════════════════════════════
   STORAGE UPLOADS
   Requiere: supabase-client.js cargado antes
   (uploadZipToR2 con wrapping requiere JSZip cargado antes)
════════════════════════════════════ */

/* ── Sanitiza un nombre para usarlo como nombre de archivo ── */
function sanitizeFileName(name) {
    return name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") // quita acentos
        .trim()
        .replace(/\s+/g, "_") // espacios -> _
        .replace(/[^a-zA-Z0-9._-]/g, "") // quita caracteres raros
        .toLowerCase();
}

/* ── Envuelve un ZIP dentro de otro ZIP, nombrado con displayName ──
   Conserva el nombre original del archivo adentro. */
async function wrapZipWithName(originalFile, displayName) {
    const zip = new JSZip();
    zip.file(originalFile.name, originalFile);

    const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
    // STORE = sin recompresión, el zip original ya viene comprimido

    const safeName = sanitizeFileName(displayName);
    return new File([blob], `${safeName}.zip`, { type: "application/zip" });
}

/* ── Helper genérico: sube un archivo vía XHR reportando progreso real ── */
function xhrUpload({ method, url, headers, file, onProgress }) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url, true);
        Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));

        xhr.upload.onprogress = (e) => {
            if (onProgress) onProgress(e.lengthComputable ? e.loaded : 0, e.lengthComputable ? e.total : file.size);
        };
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
                if (onProgress) onProgress(file.size, file.size); // asegura 100% de este archivo
                resolve(xhr.response);
            } else {
                reject(new Error(`Upload failed (${xhr.status}): ${xhr.responseText}`));
            }
        };
        xhr.onerror = () => reject(new Error("Error de red durante la subida"));
        xhr.send(file);
    });
}

/* ── Sube un archivo a un bucket de Supabase Storage y devuelve su URL pública ──
   onProgress(loadedBytes) es opcional, se llama conforme avanza la subida. */
async function uploadToBucket(bucket, file, onProgress) {
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;

    const {
        data: { session },
    } = await sb.auth.getSession();
    const token = session?.access_token || SUPABASE_ANON_KEY;

    await xhrUpload({
        method: "POST",
        url: `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`,
        headers: {
            Authorization: `Bearer ${token}`,
            apikey: SUPABASE_ANON_KEY,
            "Content-Type": file.type || "application/octet-stream",
            "x-upsert": "false",
        },
        file,
        onProgress,
    });

    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
}

/* ── Sube un ZIP a Cloudflare R2 vía URL prefirmada (protegida por sesión de Supabase) ──
   onProgress(loadedBytes) es opcional. */
async function uploadZipToR2(file, onProgress) {
    const {
        data: { session },
    } = await sb.auth.getSession();
    if (!session) throw new Error("No autenticado");

    const presignRes = await fetch("/.netlify/functions/r2-presign", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ fileName: file.name, contentType: file.type || "application/zip" }),
    });

    if (!presignRes.ok) {
        const errBody = await presignRes.json().catch(() => ({}));
        throw new Error(errBody.error || "No se pudo obtener la URL de subida");
    }
    const { uploadUrl, publicUrl } = await presignRes.json();

    await xhrUpload({
        method: "PUT",
        url: uploadUrl,
        headers: { "Content-Type": file.type || "application/zip" },
        file,
        onProgress,
    });

    return publicUrl;
}

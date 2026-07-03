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

/* ── Sube un archivo a un bucket de Supabase Storage y devuelve su URL pública ── */
async function uploadToBucket(bucket, file) {
    const ext = file.name.split(".").pop();
    const path = `${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from(bucket).upload(path, file, {
        cacheControl: "3600",
        upsert: false,
    });
    if (error) throw error;
    const { data } = sb.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
}

/* ── Sube un ZIP a Cloudflare R2 vía URL prefirmada (protegida por sesión de Supabase) ── */
async function uploadZipToR2(file) {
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

    const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/zip" },
        body: file,
    });

    if (!uploadRes.ok) throw new Error("Falló la subida a R2");

    return publicUrl;
}

/* ════════════════════════════════════
   STORAGE UPLOADS
   Requiere: supabase-client.js cargado antes
════════════════════════════════════ */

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

// netlify/functions/r2-presign.js
//
// Genera una URL prefirmada para subir un archivo directo a Cloudflare R2.
// Solo responde si la petición trae un token de sesión válido de Supabase
// (es decir, solo tú, logueado en el panel admin, puedes obtener una URL).

const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

exports.handler = async (event) => {
    if (event.httpMethod !== "POST") {
        return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
    }

    try {
        // ── 1. Verificar sesión de Supabase ──
        const authHeader = event.headers.authorization || event.headers.Authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return { statusCode: 401, body: JSON.stringify({ error: "No autorizado" }) };
        }
        const token = authHeader.replace("Bearer ", "");

        const verifyRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
            headers: {
                Authorization: `Bearer ${token}`,
                apikey: process.env.SUPABASE_ANON_KEY,
            },
        });

        if (!verifyRes.ok) {
            return { statusCode: 401, body: JSON.stringify({ error: "Sesión inválida o expirada" }) };
        }

        // ── 2. Leer datos del archivo a subir ──
        const { fileName, contentType } = JSON.parse(event.body || "{}");
        if (!fileName) {
            return { statusCode: 400, body: JSON.stringify({ error: "Falta fileName" }) };
        }

        function sanitizeFileName(name) {
            return name
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .trim()
                .replace(/\s+/g, "_")
                .replace(/[^a-zA-Z0-9._-]/g, "");
        }

        const safeName = sanitizeFileName(fileName);
        const key = `${Date.now()}-${safeName}`;

        // ── 3. Generar la URL prefirmada ──
        const s3 = new S3Client({
            region: "auto",
            endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            credentials: {
                accessKeyId: process.env.R2_ACCESS_KEY_ID,
                secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
            },
            requestChecksumCalculation: "WHEN_REQUIRED",
        });

        const command = new PutObjectCommand({
            Bucket: process.env.R2_BUCKET_NAME,
            Key: key,
            ContentType: contentType || "application/octet-stream",
        });

        const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 300 }); // válida 5 minutos

        // URL pública final (requiere que el bucket tenga un dominio público conectado, ver paso 4)
        const publicUrl = `${process.env.R2_PUBLIC_BASE_URL}/${key}`;

        return {
            statusCode: 200,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uploadUrl, publicUrl, key }),
        };
    } catch (err) {
        console.error("Presign error:", err);
        return { statusCode: 500, body: JSON.stringify({ error: "Error interno" }) };
    }
};

const { createClient } = require("@supabase/supabase-js");

// service_role: esta key nunca va al cliente, solo vive en las env vars de Netlify
const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

function getClientIp(event) {
    // Netlify pone la IP real del visitante en este header (más confiable que x-forwarded-for,
    // que un cliente podría intentar falsear si tu función confiara ciegamente en él)
    return event.headers["x-nf-client-connection-ip"] || "unknown";
}

exports.handler = async (event) => {
    const ip = getClientIp(event);

    // GET: consultar si esta IP ya reaccionó a un archivo (para pintar el botón activo)
    if (event.httpMethod === "GET") {
        const file_id = event.queryStringParameters?.file_id;
        if (!file_id) return { statusCode: 400, body: JSON.stringify({ error: "Falta file_id" }) };

        const { data } = await sb.from("file_reactions").select("reaction").eq("file_id", file_id).eq("ip_address", ip).maybeSingle();

        return { statusCode: 200, body: JSON.stringify({ userReaction: data?.reaction || null }) };
    }

    if (event.httpMethod !== "POST") {
        return { statusCode: 405, body: "Method not allowed" };
    }

    try {
        const { file_id, reaction } = JSON.parse(event.body);
        if (!file_id || !["like", "dislike"].includes(reaction)) {
            return { statusCode: 400, body: JSON.stringify({ error: "Datos inválidos" }) };
        }

        const { data: existing } = await sb
            .from("file_reactions")
            .select("reaction")
            .eq("file_id", file_id)
            .eq("ip_address", ip)
            .maybeSingle();

        let userReaction;

        if (existing?.reaction === reaction) {
            // Ya tenía este mismo voto -> lo quita (toggle off)
            await sb.from("file_reactions").delete().eq("file_id", file_id).eq("ip_address", ip);
            userReaction = null;
        } else {
            // No tenía voto, o tenía el contrario -> lo pone/cambia
            await sb.from("file_reactions").upsert({ file_id, ip_address: ip, reaction }, { onConflict: "file_id,ip_address" });
            userReaction = reaction;
        }

        // Recontamos desde la fuente de verdad y actualizamos el caché en files
        const { count: likes } = await sb
            .from("file_reactions")
            .select("*", { count: "exact", head: true })
            .eq("file_id", file_id)
            .eq("reaction", "like");

        const { count: dislikes } = await sb
            .from("file_reactions")
            .select("*", { count: "exact", head: true })
            .eq("file_id", file_id)
            .eq("reaction", "dislike");

        await sb.from("files").update({ likes, dislikes }).eq("id", file_id);

        return { statusCode: 200, body: JSON.stringify({ likes, dislikes, userReaction }) };
    } catch (err) {
        console.error(err);
        return { statusCode: 500, body: JSON.stringify({ error: "Error del servidor" }) };
    }
};

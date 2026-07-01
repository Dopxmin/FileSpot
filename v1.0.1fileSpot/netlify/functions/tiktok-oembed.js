exports.handler = async (event) => {
    const videoUrl = event.queryStringParameters?.url;

    if (!videoUrl) {
        return { statusCode: 400, body: JSON.stringify({ error: "Falta el parámetro url" }) };
    }

    try {
        const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`);
        if (!res.ok) throw new Error(`TikTok respondió ${res.status}`);
        const data = await res.json();

        return {
            statusCode: 200,
            headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=86400",
            },
            body: JSON.stringify(data),
        };
    } catch (err) {
        return {
            statusCode: 500,
            body: JSON.stringify({ error: "No se pudo obtener el embed" }),
        };
    }
};

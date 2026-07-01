const fs = require("fs");
const path = require("path");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error("❌ Faltan las variables de entorno SUPABASE_URL o SUPABASE_ANON_KEY");
    process.exit(1);
}

const FILES_TO_PATCH = [
    path.join(__dirname, "..", "index.html"),
    path.join(
        __dirname,
        "..",
        "admin",
        "E4A9F73C1D8B52A6F0CE91D7B34A68F25C1E9A7D0B36F4C8E2A15D9F7B3C640AE81F2D5C9B74E6A03CF198D2E7B5A641.html",
    ),
];

for (const filePath of FILES_TO_PATCH) {
    if (!fs.existsSync(filePath)) {
        console.warn(`⚠️  No encontrado, se omite: ${filePath}`);
        continue;
    }

    let content = fs.readFileSync(filePath, "utf8");
    content = content
        .replaceAll("__SUPABASE_URL__", SUPABASE_URL)
        .replaceAll("__SUPABASE_ANON_KEY__", SUPABASE_ANON_KEY);

    fs.writeFileSync(filePath, content, "utf8");
    console.log(`✅ Variables inyectadas en: ${filePath}`);
}

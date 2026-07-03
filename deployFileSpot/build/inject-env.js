// build/inject-env.js
// Reemplaza los placeholders __SUPABASE_URL__ y __SUPABASE_ANON_KEY__
// usando las variables de entorno de Netlify.
// Ahora también parchea assets/js/supabase-client.js (antes solo HTML).

const fs = require("fs");
const path = require("path");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error("❌ Faltan las variables de entorno SUPABASE_URL o SUPABASE_ANON_KEY");
    process.exit(1);
}

// Ya NO hace falta parchear index.html ni admin.html directamente,
// las credenciales ahora solo viven en supabase-client.js.
const FILES_TO_PATCH = [path.join(__dirname, "..", "assets", "js", "supabase-client.js")];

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

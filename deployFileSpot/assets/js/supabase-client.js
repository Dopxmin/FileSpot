/* ════════════════════════════════════
   SUPABASE CONFIG
   Compartido entre index.html y admin.html
════════════════════════════════════ */
const SUPABASE_URL = "__SUPABASE_URL__";
const SUPABASE_ANON_KEY = "__SUPABASE_ANON_KEY__";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const BUCKET_FILES = "filestore-files";
const BUCKET_IMAGES = "filestore-images";

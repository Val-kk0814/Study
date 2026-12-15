# StudyApp
1. **Supabase**: new project → SQL editor → run `supabase/schema.sql`. Auth → Providers → Email on; disable "Allow new signups" after you sign in once (RLS lets any signed-in user access all data).
2. **Gemini**: get a free key at aistudio.google.com.
3. **GitHub**: push this folder to a repo.
4. **Vercel**: import repo (Vite preset). Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`. In Supabase Auth → URL config, add your Vercel URL.
5. Local dev: `npm i && npx vercel dev` (needed so `/api/gemini` works).
Open on your phone → Add to Home Screen.

PDFs are read in the browser with pdf.js (text only is sent to Gemini; nothing is stored). Scanned PDFs have no text: upload page photos instead.

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the backend runs, e.g. http://localhost:8000. Set in .env.local or on Vercel. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

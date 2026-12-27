

import { createBrowserClient } from "@supabase/ssr";

const VITE_SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

const VITE_SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabase = createBrowserClient(
  VITE_SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY,
  {
    cookieOptions: {
      domain: ".domtech.co.ke",
      path: "/",
      sameSite: "lax",
      secure: true
    }
  }
);

export default supabase;

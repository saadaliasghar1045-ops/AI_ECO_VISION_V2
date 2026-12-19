// Creating supabase client using the createClient method and passing SUPABAS_URL
// and SUPABASE_PUBLISHABLE_KEY 

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://oqvdloirhznxxqegxmvl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_w1YiBKA4bK8O9487GKD40g_hZvDEavi";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

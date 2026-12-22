// Creating supabase client using the createClient method and passing SUPABAS_URL
// and SUPABASE_PUBLISHABLE_KEY 

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://oqvdloirhznxxqegxmvl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_w1YiBKA4bK8O9487GKD40g_hZvDEavi";

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

// Asks the Supabase server whether the saved session is still real.
// getSession() only reads browser storage, so it can report a dead session as logged in.
export async function checkSession() {
    const { error } = await supabase.auth.getUser();
    if (!error) return "valid";

    const isDead = error.name === "AuthSessionMissingError"
        || [400, 401, 403, 404].includes(error.status);
    if (!isDead) return "unknown"; // network or server problem: keep the session

    await supabase.auth.signOut({ scope: "local" });
    return "signed-out";
}

import { supabase } from "./supabase.js";

// signed-in users go to the dashboard, everyone else to create an account
const link = document.getElementById("dashboard-link");

function point(session) {
    link.href = session ? "pages/dashboard.html#home" : "pages/signup.html";
}

supabase.auth.onAuthStateChange((event, session) => point(session));

link.addEventListener("click", async (e) => {
    e.preventDefault();
    const { data: { session } } = await supabase.auth.getSession();
    point(session);
    window.location.href = link.href;
});

import { supabase } from "./supabase.js";

const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const message = document.getElementById("auth-message");
const submitButton = document.getElementById("submit-btn");
const originalButtonText = submitButton ? submitButton.textContent.trim() : "";

document.getElementById("theme-toggle")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ecovision-theme", next);
});

function showMessage(text, type) {
    if (!message) return;
    message.textContent = text;
    message.className = `auth-message ${type}`;
}

function setLoading(loading) {
    if (!submitButton) return;
    submitButton.disabled = loading;
    submitButton.textContent = loading ? "Please wait..." : originalButtonText;
}

document.querySelectorAll(".toggle-password").forEach(button => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.target);
        const icon = button.querySelector(".eye-icon");
        if (!input) return;

        const showPassword = input.type === "password";
        input.type = showPassword ? "text" : "password";

        if (icon) {
            icon.src = showPassword
                ? "../assets/icons/eye-off.svg"
                : "../assets/icons/eye.svg";
        }

        button.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
        button.setAttribute("aria-pressed", String(showPassword));
    });
});

if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();

        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        setLoading(true);
        if (message) message.className = "auth-message";

        try {
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;

            showMessage("Login successful! Redirecting...", "success");
            window.location.href = "dashboard.html";
        } catch (error) {
            showMessage(error.message || "Login failed.", "error");
        } finally {
            setLoading(false);
        }
    });
}

if (signupForm) {
    signupForm.addEventListener("submit", async event => {
        event.preventDefault();

        const fullName = document.getElementById("full-name").value.trim();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;

        if (!fullName) {
            showMessage("Please enter your full name.", "error");
            return;
        }

        setLoading(true);
        if (message) message.className = "auth-message";

        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: { full_name: fullName }
                }
            });

            if (error) throw error;

            if (data.session) {
                showMessage("Account created! Redirecting...", "success");
                window.location.href = "dashboard.html";
            } else {
                showMessage(
                    "Account created! Please check your email to confirm your account before signing in.",
                    "success"
                );
                signupForm.reset();
            }
        } catch (error) {
            showMessage(error.message || "Signup failed.", "error");
        } finally {
            setLoading(false);
        }
    });
}

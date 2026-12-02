"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LockKeyhole, Mail } from "lucide-react";
import { createClient } from "@/utils/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    const normalizedEmail = email.trim();

    if (!normalizedEmail || !password) {
      setError("Enter both email and password.");
      return;
    }

    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (signInError || !data.session || !data.user) {
      setError(signInError?.message ?? "Login failed. Check your email and password.");
      setLoading(false);
      return;
    }

    const { data: staff, error: staffError } = await supabase
      .from("staff")
      .select("role")
      .eq("user_id", data.user.id)
      .eq("active", true)
      .maybeSingle();

    if (staffError || !staff) {
      await supabase.auth.signOut();
      setError(staffError?.message ?? "This account is not an active staff member.");
      setLoading(false);
      return;
    }

    router.replace(staff.role === "desk" ? "/desk" : staff.role === "scanner" ? "/scan" : "/dashboard");
  }

  return (
    <main className="login-page" suppressHydrationWarning>
      <section className="login-art" aria-label="GDG on Campus brand panel">
        <div className="brand-lockup login-brand">
          <div className="brand-mark">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>Google Developer Group</strong>
            <small>on Campus · University Chapter</small>
          </div>
        </div>
        <div className="login-illustration">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="ticket-card">
            <div className="qr">▦</div>
            <div>
              <small>CHECK-IN PASS</small>
              <strong>DEVFEST 2026</strong>
            </div>
          </div>
          <div className="float-pill blue">✓</div>
          <div className="float-pill green">ID</div>
        </div>
        <p className="login-quote">
          Fast entry. Friendly desks. <strong>Zero fuss.</strong>
        </p>
      </section>
      <section className="login-form-wrap">
        <div className="login-form">
          <div className="mobile-brand">
            <div className="brand-mark">
              <span />
              <span />
              <span />
              <span />
            </div>
            <strong>GDG on Campus</strong>
          </div>
          <p className="eyebrow">DevFest 2026 · Staff portal</p>
          <h1>
            Welcome back<span>.</span>
          </h1>
          <p className="subtitle">Sign in to manage the check-in experience.</p>
          <label>
            Email
            <div className="input-wrap">
              <Mail size={18} />
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="staff@gdgcampus.org"
                aria-label="Staff email"
              />
            </div>
          </label>
          <label>
            Password
            <div className="input-wrap">
              <LockKeyhole size={18} />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void handleLogin();
                }}
                placeholder="••••••••"
                aria-label="Password"
              />
            </div>
          </label>
          {error ? (
            <p style={{ color: "#EA4335", fontSize: 13, fontWeight: 700 }}>{error}</p>
          ) : null}
          <button className="login-button" onClick={handleLogin} disabled={loading || !email.trim() || !password}>
            {loading ? "Signing in…" : "Log in"} <ArrowRight size={19} />
          </button>
          <p className="login-help">
            Need help? <button>Contact an organizer</button>
          </p>
        </div>
        <footer>#GDGOnCampus · Google Developer Group on Campus</footer>
      </section>
    </main>
  );
}

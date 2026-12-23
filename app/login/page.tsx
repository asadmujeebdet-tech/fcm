"use client";

import { Suspense, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";

const DEFAULT_EMAIL = process.env.NEXT_PUBLIC_EMAIL ?? "";
// SECURITY: never prefill the password. NEXT_PUBLIC_* values are compiled into
// the browser bundle, and /login is public, so anyone could read it.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm defaultEmail={DEFAULT_EMAIL} />
    </Suspense>
  );
}

function LoginForm({ defaultEmail }: { defaultEmail: string }) {
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Invalid email or password.");
        setLoading(false);
        return;
      }

      const next = new URL(
        searchParams.get("next") || "/dashboard",
        window.location.origin,
      );
      window.location.assign(
        next.origin === window.location.origin ? next.href : "/dashboard",
      );
    } catch {
      setError("Unable to sign in. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main className="login-preview-page">
      <section className="login-preview-shell">
        <div className="login-form-panel">
          <div className="login-form-inner">
            <div className="login-brand">
              <div className="login-brand-icon">
                <img src="/icon.svg" alt="" width="40" />
              </div>
              <span>FCM Broadcast</span>
            </div>
            <div className="login-copy">
              <h1>Welcome back</h1>
              <p>Sign in to manage your notification campaigns.</p>
            </div>
            <form onSubmit={handleSubmit} className="login-fields">
              <div>
                <label htmlFor="email">Email</label>
                <Input
                  id="email"
                  autoComplete="username"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="login-input"
                />
              </div>
              <div>
                <label htmlFor="password">Password</label>
                <div className="login-password-wrap">
                  <Input
                    id="password"
                    autoComplete="current-password"
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="login-input"
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="login-eye"
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              {error && <p className="login-error">{error}</p>}
              <Button type="submit" disabled={loading} className="login-button">
                {loading ? "Signing in..." : "Sign in"}
              </Button>
            </form>
          </div>
        </div>
      </section>
    </main>
  );
}

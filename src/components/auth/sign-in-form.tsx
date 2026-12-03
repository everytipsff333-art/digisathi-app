"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";

export function SignInForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    try {
      const result = await signIn("credentials", {
        email: formData.get("email"),
        password: formData.get("password"),
        redirect: false,
        callbackUrl: "/",
      });

      if (!result || result.error) {
        setError(
          "Sign in failed. Check your email and password, then try again.",
        );
        return;
      }

      router.replace(result.url ?? "/");
      router.refresh();
    } catch (error) {
      console.error("Sign-in request failed:", error);
      setError("Sign in is temporarily unavailable. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="sign-in-form" onSubmit={handleSubmit}>
      <label className="field-label" htmlFor="email">
        Email address
        <input
          autoComplete="username"
          className="text-input"
          id="email"
          name="email"
          placeholder="you@example.com"
          required
          type="email"
        />
      </label>
      <label className="field-label" htmlFor="password">
        Password
        <input
          autoComplete="current-password"
          className="text-input"
          id="password"
          name="password"
          placeholder="Enter your password"
          required
          type="password"
        />
      </label>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="primary-button" disabled={isSubmitting} type="submit">
        {isSubmitting ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}

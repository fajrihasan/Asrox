"use client";

import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, KeyRound, Mail } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { getTranslations, useLanguagePreference } from "@/lib/i18n";
import {
  forgotPasswordAction,
  loginAction,
  registerAction,
  resendConfirmationAction,
  resetPasswordAction,
  type AuthActionState,
} from "@/app/actions/auth";

type AuthMode = "login" | "register" | "forgot" | "confirm" | "reset";

const emptyState: AuthActionState = {};

export function AuthForm({
  mode,
  emailAddress,
  initialError,
  initialSuccess,
}: {
  mode: AuthMode;
  emailAddress?: string;
  initialError?: string;
  initialSuccess?: string;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [language, setLanguage] = useLanguagePreference();
  const t = getTranslations(language);
  const action =
    mode === "login"
      ? loginAction
      : mode === "register"
        ? registerAction
        : mode === "reset"
          ? resetPasswordAction
          : forgotPasswordAction;
  const [state, formAction, pending] = useActionState(action, {
    ...emptyState,
    error: initialError,
    success: initialSuccess,
  });
  const [resendState, resendAction, resending] = useActionState(
    resendConfirmationAction,
    emptyState,
  );

  const heading = t.auth.headings[mode];

  return (
    <main className="auth-page">
      <div className="auth-ambient auth-ambient-one" /><div className="auth-ambient auth-ambient-two" />
      <div className="auth-shell">
        <div className="auth-topbar">
          <Link href="/" className="auth-brand"><BrandMark /></Link>
          <div className="lang-toggle-pill" role="group" aria-label={t.settings.languageLabel}>
            <button type="button" className={language === "id" ? "active" : ""} onClick={() => setLanguage("id")}>ID</button>
            <button type="button" className={language === "en" ? "active" : ""} onClick={() => setLanguage("en")}>EN</button>
          </div>
        </div>
        <div className="auth-card">
          {mode === "confirm" ? (
            <div className="confirmation-view">
              <span className="confirmation-illustration"><Mail size={31} /><span><Check size={17} /></span></span>
              <span className="eyebrow">{t.auth.oneMoreStep}</span>
              <h1>{heading.title}</h1>
              <p>{heading.copy}</p>
              <div className="confirmation-email">{emailAddress || t.auth.emailPlaceholderFallback}</div>
              {resendState.error && <div className="auth-error" role="alert">{resendState.error}</div>}
              {resendState.success && <div className="auth-success" role="status"><Check size={15} />{resendState.success}</div>}
              <form action={resendAction}>
                <input type="hidden" name="email" value={emailAddress ?? ""} />
                <button className="primary-button auth-submit" type="submit" disabled={resending}>
                  {resending ? <span className="loading-spinner" /> : t.auth.resendEmail} <ArrowRight size={17} />
                </button>
              </form>
              <Link className="auth-back-link" href="/login"><ArrowLeft size={15} /> {t.auth.backToLogin}</Link>
              <span className="confirmation-hint">{t.auth.spamHint}</span>
            </div>
          ) : (
            <>
              <span className="eyebrow">{mode === "login" ? t.auth.eyebrowLogin : mode === "register" ? t.auth.eyebrowRegister : t.auth.eyebrowOther}</span>
              <h1>{heading.title}</h1>
              <p className="auth-intro">{heading.copy}</p>
              <form className="auth-form" action={formAction}>
                {mode === "register" && (
                  <>
                    <label>{t.auth.displayName}<input name="fullName" placeholder={t.auth.displayNamePlaceholder} required minLength={2} maxLength={80} autoComplete="name" /></label>
                    <label>{t.auth.username}<input name="username" placeholder={t.auth.usernamePlaceholder} required minLength={3} maxLength={24} pattern="[a-z0-9_]+" autoComplete="username" /></label>
                  </>
                )}
                {mode !== "reset" && <label>{t.auth.email}<input name="email" type="email" placeholder={t.auth.emailPlaceholder} required autoComplete="email" /></label>}
                {(mode === "login" || mode === "register" || mode === "reset") && (
                  <label>
                    <span className="label-row">{t.auth.password}{mode === "login" && <Link href="/forgot-password">{t.auth.forgotPassword}</Link>}</span>
                    <span className="password-field"><input name="password" type={showPassword ? "text" : "password"} placeholder={t.auth.passwordPlaceholder} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? t.auth.hidePasswordAria : t.auth.showPasswordAria}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
                  </label>
                )}
                {(mode === "register" || mode === "reset") && <label>{t.auth.confirmPassword}<input name="confirmPassword" type={showPassword ? "text" : "password"} placeholder={t.auth.confirmPasswordPlaceholder} required minLength={8} autoComplete="new-password" /></label>}
                {mode === "login" && <label className="remember-option"><input type="checkbox" name="remember" /> {t.auth.rememberMe}</label>}
                {state.error && <div className="auth-error" role="alert">{state.error}</div>}
                {state.success && <div className="auth-success" role="status"><Check size={15} />{state.success}</div>}
                <button className="primary-button auth-submit" type="submit" disabled={pending}>
                  {pending ? <span className="loading-spinner" /> : mode === "login" ? t.auth.submitLogin : mode === "register" ? t.auth.submitRegister : mode === "reset" ? t.auth.submitReset : t.auth.submitForgot}
                  <ArrowRight size={17} />
                </button>
              </form>
              {mode === "login" ? <p className="auth-switch">{t.auth.noAccount} <Link href="/register">{t.auth.registerLink}</Link></p> : mode === "register" ? <p className="auth-switch">{t.auth.haveAccount} <Link href="/login">{t.auth.loginLink}</Link></p> : <Link className="auth-back-link" href="/login"><ArrowLeft size={15} /> {t.auth.backToLogin}</Link>}
              {(mode === "login" || mode === "register") && <p className="auth-demo-note">{t.auth.supabaseNote}</p>}
            </>
          )}
        </div>
        <div className="auth-footer"><span><KeyRound size={13} /> {t.auth.footerControl}</span><span>© 2026 Koneksi</span></div>
      </div>
      <aside className="auth-side-note">
        <div className="auth-side-orbit"><span className="side-chat side-chat-one">{t.auth.sideBubbleOne}</span><span className="side-chat side-chat-two">{t.auth.sideBubbleTwo}</span><span className="side-chat-icon"><Mail size={30} /></span></div>
        <h2>{t.auth.sideTitleTop}<br />{t.auth.sideTitleBottom}</h2><p>{t.auth.sideCopy}</p>
      </aside>
    </main>
  );
}

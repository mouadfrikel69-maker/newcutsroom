"use client";

import { useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { track } from "@/lib/analytics";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import {
  AuthError,
  enterDemoWorkspace,
  signIn,
  signUp,
  validateEmail,
  validateName,
  validatePassword,
} from "@/lib/auth";

const ROOM_LIGHTS = [
  { id: "ember", name: "Ember", color: "#FF5A3C" },
  { id: "amber", name: "Amber", color: "#F5B759" },
  { id: "lime", name: "Limelight", color: "#B7E36B" },
  { id: "ice", name: "Ice", color: "#7BD5FF" },
  { id: "rose", name: "Rose", color: "#FF7DB1" },
] as const;

type Mode = "sign-in" | "sign-up";
type FieldName = "name" | "email" | "password";
type FieldErrors = Partial<Record<FieldName, string>>;

interface FieldProps {
  id: FieldName;
  label: string;
  type: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  icon: ReactNode;
  error?: string;
  hint?: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  trailing?: ReactNode;
}

function Field({ id, label, type, value, placeholder, autoComplete, icon, error, hint, onChange, onBlur, trailing }: FieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className={`field__control${trailing ? " field__control--trailing" : ""}`}>
        <span className="field__icon" aria-hidden="true">
          {icon}
        </span>
        <input
          id={id}
          name={id}
          type={type}
          value={value}
          placeholder={placeholder}
          autoComplete={autoComplete}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="field__input"
        />
        {trailing}
      </div>
      {error ? (
        <p className="field__error" id={`${id}-error`} role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AuthScreen({ mode }: { mode: Mode }) {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const isSignUp = mode === "sign-up";

  const [lightIndex, setLightIndex] = useState(0);
  const [lightPull, setLightPull] = useState(0);
  const light = ROOM_LIGHTS[lightIndex];

  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<"idle" | "submitting">("idle");

  const validateField = (field: FieldName, value: string) => {
    if (field === "name") return validateName(value);
    if (field === "email") return validateEmail(value);
    return isSignUp ? validatePassword(value) : value ? "" : "Enter your password.";
  };

  const updateValue = (field: FieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFormError("");
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: validateField(field, value) }));
    }
  };

  const blurField = (field: FieldName) => {
    const value = values[field];
    if (!value && !isSignUp && field === "name") return;
    setErrors((current) => ({ ...current, [field]: validateField(field, value) }));
  };

  const cycleLight = () => {
    setLightIndex((index) => (index + 1) % ROOM_LIGHTS.length);
    setLightPull((pull) => pull + 1);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status === "submitting") return;

    const nextErrors: FieldErrors = {
      email: validateField("email", values.email),
      password: validateField("password", values.password),
    };
    if (isSignUp) nextErrors.name = validateField("name", values.name);

    const cleanErrors = Object.fromEntries(Object.entries(nextErrors).filter(([, message]) => Boolean(message)));
    setErrors(cleanErrors);
    if (Object.keys(cleanErrors).length > 0) {
      setFormError("");
      const firstInvalid = (isSignUp ? ["name", "email", "password"] : ["email", "password"]).find(
        (field) => cleanErrors[field as FieldName],
      );
      if (firstInvalid) document.getElementById(firstInvalid)?.focus();
      return;
    }

    setStatus("submitting");
    setFormError("");
    track(isSignUp ? "signup_started" : "signin_completed");
    try {
      if (isSignUp) {
        await signUp({ name: values.name, email: values.email, password: values.password });
        track("signup_completed");
        router.push("/dashboard?welcome=1");
      } else {
        await signIn({ email: values.email, password: values.password });
        router.push("/dashboard");
      }
      router.refresh();
    } catch (error) {
      setStatus("idle");
      if (error instanceof AuthError && error.code === "exists") {
        setErrors((current) => ({ ...current, email: error.message }));
      } else {
        setFormError(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      }
    }
  };

  const handleDemo = async () => {
    if (status === "submitting") return;
    setStatus("submitting");
    setFormError("");
    try {
      await enterDemoWorkspace();
      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      setStatus("idle");
      setFormError(error instanceof Error ? error.message : "The demo workspace could not be opened. Please try again.");
    }
  };

  return (
    <div className="auth-page" style={{ "--lamp": light.color } as CSSProperties}>
      <header className="auth-top">
        <div className="wrap auth-top__inner">
          <Logo />
          <a href="/" className="auth-top__back">
            <ArrowLeft size={16} aria-hidden="true" />
            Back to home
          </a>
        </div>
      </header>

      <main className="auth-shell wrap">
        <section className="auth-stage" aria-label="Room light">
          <div className="lamp-zone">
            <div className="lamp-beam" aria-hidden="true" />
            <div className="lamp-rig-wrap">
              <motion.div
                key={light.id}
                className="lamp-rig"
                initial={reduceMotion ? false : { rotate: -2.5, y: -6 }}
                animate={{ rotate: 0, y: 0 }}
                transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 190, damping: 13 }}
              >
                <span className="lamp-cable" aria-hidden="true" />
                <span className="lamp-cap" aria-hidden="true" />
                <span className="lamp-shade" aria-hidden="true" />
                <span className="lamp-bulb" aria-hidden="true" />
                <motion.button
                  key={lightPull}
                  type="button"
                  className="lamp-cord"
                  onClick={cycleLight}
                  whileTap={reduceMotion ? undefined : { y: 10 }}
                  transition={{ type: "spring", stiffness: 420, damping: 20 }}
                  aria-label={`Pull the lamp cord to switch the room light. Current light: ${light.name}.`}
                >
                  <span className="lamp-cord__line" aria-hidden="true" />
                  <span className="lamp-cord__knob" aria-hidden="true" />
                </motion.button>
              </motion.div>
            </div>
            <p className="lamp-hint" aria-hidden="true">
              Pull the cord to change the light
            </p>
          </div>

          <div className="auth-stage__copy">
            <p className="eyebrow eyebrow--center">The cutting room</p>
            <h2>Every great post starts with one good cut.</h2>
            <p>Long footage in. Sharp clips out. Open your studio and turn one upload into a week of posts.</p>
          </div>

          <div className="light-picker" role="group" aria-label="Room light colour">
            <span className="light-picker__label">
              Room light <strong>{light.name}</strong>
            </span>
            <div className="light-picker__dots">
              {ROOM_LIGHTS.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className="light-dot"
                  style={{ "--dot": item.color } as CSSProperties}
                  aria-pressed={index === lightIndex}
                  aria-label={`Room light ${item.name}`}
                  onClick={() => setLightIndex(index)}
                >
                  <span aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <p className="sr-only" aria-live="polite">
            Room light is now {light.name}.
          </p>
        </section>

        <section className="auth-panel" aria-labelledby="auth-title">
          <div className="auth-card">
            <div className="auth-card__top">
              <span className="auth-card__mode">{isSignUp ? "Create account" : "Sign in"}</span>
              <a href={isSignUp ? "/sign-in" : "/sign-up"} className="auth-card__switch-top">
                {isSignUp ? "I already have a studio" : "Create a studio"}
              </a>
            </div>

            <h1 id="auth-title">{isSignUp ? "Create your cutting room." : "Welcome back to the cutting room."}</h1>
            <p className="auth-card__lead">
              {isSignUp
                ? "One account, one clean workspace for turning long footage into sharp vertical clips."
                : "Sign in to open your studio, pick up your footage and get the next batch of clips out."}
            </p>

            <form className="auth-form" noValidate onSubmit={handleSubmit}>
              <AnimatePresence initial={false}>
                {formError && (
                  <motion.div
                    className="form-banner"
                    role="alert"
                    initial={reduceMotion ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                  >
                    <AlertCircle size={18} aria-hidden="true" />
                    <div>
                      <strong>We couldn&rsquo;t open the studio.</strong>
                      <p>{formError}</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {isSignUp && (
                <Field
                  id="name"
                  label="Your name"
                  type="text"
                  value={values.name}
                  placeholder="Sam Rivera"
                  autoComplete="name"
                  icon={<User size={17} />}
                  error={errors.name}
                  onChange={(value) => updateValue("name", value)}
                  onBlur={() => blurField("name")}
                />
              )}

              <Field
                id="email"
                label="Email address"
                type="email"
                value={values.email}
                placeholder="you@studio.com"
                autoComplete="email"
                icon={<Mail size={17} />}
                error={errors.email}
                onChange={(value) => updateValue("email", value)}
                onBlur={() => blurField("email")}
              />

              <Field
                id="password"
                label="Password"
                type={showPassword ? "text" : "password"}
                value={values.password}
                placeholder={isSignUp ? "At least 8 characters" : "Your password"}
                autoComplete={isSignUp ? "new-password" : "current-password"}
                icon={
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                }
                error={errors.password}
                hint={isSignUp ? "Use at least 8 characters with one letter and one number." : undefined}
                onChange={(value) => updateValue("password", value)}
                onBlur={() => blurField("password")}
                trailing={
                  <button
                    type="button"
                    className="field__toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                }
              />

              {!isSignUp && (
                <p className="auth-forgot">
                  <a href="/forgot-password">Forgot your password?</a>
                </p>
              )}

              <button type="submit" className="btn btn-primary btn-lg btn-block auth-submit" disabled={status === "submitting"}>
                {status === "submitting" ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {isSignUp ? "Creating your studio…" : "Opening your studio…"}
                  </>
                ) : (
                  <>
                    {isSignUp ? "Create my studio" : "Open my studio"}
                    <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            <div className="auth-divider">
              <span>or skip the form</span>
            </div>

            <button type="button" className="btn btn-secondary btn-block" onClick={handleDemo} disabled={status === "submitting"}>
              <Sparkles size={17} aria-hidden="true" />
              Enter the demo workspace
            </button>

            <p className="auth-card__privacy">
              <ShieldCheck size={15} aria-hidden="true" />
              Accounts are stored on the Cutsroom server. Passwords are salted and hashed, and new emails are verified before the account is fully set up.
            </p>

            <p className="auth-card__switch">
              {isSignUp ? (
                <>
                  Already have a cutting room? <a href="/sign-in">Sign in</a>
                </>
              ) : (
                <>
                  New to Cutsroom? <a href="/sign-up">Create an account</a>
                </>
              )}
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}

import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/PasswordForms";

export const metadata: Metadata = {
  title: "Forgot password — Cutsroom",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}

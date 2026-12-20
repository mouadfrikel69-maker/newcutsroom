import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/AuthScreen";

export const metadata: Metadata = {
  title: "Sign in — Cutsroom",
  description: "Sign in to your Cutsroom cutting room and turn long footage into sharp vertical clips.",
};

export default function SignInPage() {
  return <AuthScreen mode="sign-in" />;
}

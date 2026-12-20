import type { Metadata } from "next";
import { AuthScreen } from "@/components/auth/AuthScreen";

export const metadata: Metadata = {
  title: "Create your account — Cutsroom",
  description: "Create a Cutsroom account and start turning long footage into sharp vertical clips.",
};

export default function SignUpPage() {
  return <AuthScreen mode="sign-up" />;
}

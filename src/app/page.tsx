import type { Metadata } from "next";
import { LandingPage } from "@/components/site/LandingPage";

export const metadata: Metadata = {
  title: "Cutsroom — Long footage in. Sharp clips out.",
  description:
    "Upload one long video, get ranked vertical 1080×1920 clips with captions, a clip library, a content calendar and direct YouTube scheduling. Free to start.",
  alternates: { canonical: "/" },
};

export default function Page() {
  return <LandingPage />;
}

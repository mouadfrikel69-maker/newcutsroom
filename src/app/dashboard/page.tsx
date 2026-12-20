import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudioClient } from "@/components/studio/StudioClient";
import { getServerUser } from "@/lib/server/auth";
import { listProjects } from "@/lib/server/projects";
import { listLibrary } from "@/lib/server/library";
import { listSchedules } from "@/lib/server/publish";

export const metadata: Metadata = {
  title: "Clip studio — Cutsroom",
};

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const user = await getServerUser();
  if (!user) redirect("/sign-in?next=/dashboard");
  const params = await searchParams;
  const [projects, library, schedules] = await Promise.all([
    listProjects(user.id),
    listLibrary(user.id),
    listSchedules(user.id),
  ]);
  return (
    <StudioClient
      user={{ name: user.name, email: user.email, emailVerified: user.emailVerified }}
      initialProjects={projects}
      initialLibrary={library}
      initialSchedules={schedules
        .filter((item) => item.status !== "cancelled")
        .map((item) => ({ clipId: item.clipId, status: item.status, scheduledFor: item.scheduledFor }))}
      notice={
        params.welcome
          ? "Your cutting room is ready. Upload footage or try the sample reel to make your first clips."
          : undefined
      }
    />
  );
}

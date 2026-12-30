import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Exports now live directly inside the Dashboard header (`Export` button)
 * so this route redirects cleanly for any existing bookmarks.
 */
export default async function ExportsRedirectPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  redirect(session.user.role === "ASSISTANT" ? "/submit" : "/dashboard");
}

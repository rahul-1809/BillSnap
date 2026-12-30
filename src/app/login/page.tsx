import * as React from "react";
import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { LoginForm } from "@/components/auth/login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) {
    redirect(session.user.role === "ASSISTANT" ? "/review" : "/dashboard");
  }

  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 bg-[var(--color-background)] safe-top safe-bottom">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex flex-col items-center text-center gap-3">
          <Image
            src="/brand/billsnap-logo.jpg"
            alt="BillSnap"
            width={72}
            height={72}
            className="h-[72px] w-[72px] rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] object-cover"
            priority
          />
          <div className="flex flex-col gap-1">
            <h1 className="font-serif text-3xl tracking-tight text-[var(--color-primary)]">
              BillSnap
            </h1>
            <p className="text-sm text-[var(--color-text-muted)]">
              Company expense capture &amp; review
            </p>
          </div>
        </div>

        <Card elevated className="p-6 sm:p-7">
          <React.Suspense
            fallback={
              <div className="h-48 animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
            }
          >
            <LoginForm googleEnabled={googleEnabled} />
          </React.Suspense>
        </Card>
      </div>
    </div>
  );
}

import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { AuthError, requireRole } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rows = await db
    .select({
      id: categories.id,
      name: categories.name,
      normalizedKey: categories.normalizedKey,
      isDefault: categories.isDefault,
    })
    .from(categories)
    .orderBy(asc(categories.name));

  return NextResponse.json(
    { categories: rows },
    {
      headers: {
        "Cache-Control": "private, max-age=300",
      },
    }
  );
}

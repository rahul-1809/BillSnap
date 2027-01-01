import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { categories } from "@/db/schema";
import { requireRole } from "@/lib/auth-helpers";
import { handleApiError } from "@/lib/api-error";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireRole(["DIRECTOR", "MANAGER", "ASSISTANT"]);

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
  } catch (err) {
    return handleApiError(
      err,
      "categories GET",
      "Could not load categories."
    );
  }
}

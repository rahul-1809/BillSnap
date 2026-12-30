import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const checkDb = request.nextUrl.searchParams.get("db") === "1";
  const timestamp = new Date().toISOString();

  if (checkDb) {
    try {
      await db.execute(sql`SELECT 1`);
      return NextResponse.json({
        status: "ok",
        db: "ok",
        timestamp,
      });
    } catch (err) {
      console.error("Health check DB ping failed:", err);
      return NextResponse.json(
        {
          status: "error",
          db: "unreachable",
          timestamp,
        },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({
    status: "ok",
    timestamp,
  });
}

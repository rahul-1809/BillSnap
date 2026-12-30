import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const DEFAULT_CATEGORIES = [
  "Food",
  "Travel",
  "Transport",
  "Rent",
  "Entertainment",
  "Vehicle maintenance",
  "EMI",
  "Other",
];

function normalizeKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be set before running seed");
  }

  const client = postgres(databaseUrl, { max: 1 });
  const db = drizzle(client, { schema });

  try {
    console.log("Seeding default categories...");
    for (const name of DEFAULT_CATEGORIES) {
      await db
        .insert(schema.categories)
        .values({
          name,
          normalizedKey: normalizeKey(name),
          isDefault: true,
        })
        .onConflictDoNothing({ target: schema.categories.normalizedKey });
    }
    console.log(`Ensured ${DEFAULT_CATEGORIES.length} default categories.`);

    const managerEmail = process.env.SEED_MANAGER_EMAIL?.trim().toLowerCase();
    const managerName =
      process.env.SEED_MANAGER_NAME?.trim() || "Financial Manager";
    const managerPassword = process.env.SEED_MANAGER_PASSWORD;

    if (managerEmail) {
      const existing = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, managerEmail))
        .limit(1);

      if (existing.length === 0) {
        if (!managerPassword || managerPassword.length < 8) {
          throw new Error(
            "SEED_MANAGER_PASSWORD (min 8 chars) is required when seeding initial manager"
          );
        }

        const passwordHash = await bcrypt.hash(managerPassword, 12);
        await db.insert(schema.users).values({
          name: managerName,
          email: managerEmail,
          role: "MANAGER",
          passwordHash,
          isActive: true,
        });
        console.log(`Seeded initial MANAGER account: ${managerEmail}`);
      } else {
        console.log(`MANAGER account already exists: ${managerEmail}`);
      }
    } else {
      console.log(
        "SEED_MANAGER_EMAIL not set; skipping initial manager creation."
      );
    }
  } finally {
    await client.end();
  }
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

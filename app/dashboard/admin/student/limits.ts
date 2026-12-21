import { createClient } from "@/lib/supabase/server";

export async function unlimitedStudents(): Promise<string[]> {
  const db = await createClient();
  const { data, error } = await db.rpc("admin_unlimited_students" as never);
  if (error) throw new Error("Status batas perangkat tidak dapat dimuat.");
  return (data as string[] | null) ?? [];
}

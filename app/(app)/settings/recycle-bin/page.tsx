import { loadRecycleBin } from "@/lib/data/recycle-bin";
import { takeSnapshot } from "@/lib/data/snapshot";
import { createClient } from "@/lib/supabase/server";
import { RecycleBinView } from "./recycle-bin-view";

export default async function RecycleBinPage() {
  const supabase = await createClient();
  const initial = await takeSnapshot("recycle-bin", () =>
    loadRecycleBin(supabase),
  );
  return <RecycleBinView initial={initial} />;
}

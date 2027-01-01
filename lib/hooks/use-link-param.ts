import { useEffect, useEffectEvent } from "react";
import { useSearchParams } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/types/database";

/**
 * Runs `onValue` when the address carries `?name=value`, then takes it out of
 * the address, so a refresh or Back does not run it again. It also works when
 * the page is already open, which is how search opens a record of the module
 * you are in.
 */
export function useLinkParam(name: string, onValue: (value: string) => void): void {
  const value = useSearchParams().get(name);
  const handle = useEffectEvent(onValue);

  useEffect(() => {
    if (value === null) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(name) !== value) return; // already handled
    url.searchParams.delete(name);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    handle(value);
  }, [name, value]);
}

type FindResult = { data: unknown; error: { message: string } | null };

/**
 * Opens the record named by `?name=<id>`. It is read from the database and not
 * looked up in the list on screen: that list can be older than the link, or
 * hold only part of the records.
 */
export function useLinkedRecord<Found extends FindResult>(
  name: string,
  find: (supabase: SupabaseClient<Database>, id: string) => PromiseLike<Found>,
  open: (record: NonNullable<Found["data"]>) => void,
): void {
  useLinkParam(name, (id) => {
    void (async () => {
      try {
        const { data, error } = await find(createClient(), id);
        if (error) throw new Error(error.message);
        if (data) open(data);
        else toast.error(`That ${name} no longer exists`);
      } catch (error) {
        console.error(`[link] ${name} failed to load:`, error);
        toast.error(`Couldn't open the ${name}. Please try again.`);
      }
    })();
  });
}

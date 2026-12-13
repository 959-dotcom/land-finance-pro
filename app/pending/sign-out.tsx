"use client";

import { createLandClient } from "@/lib/supabase/client";
import { landButtonClass } from "@/app/components/LandScreen";

export default function PendingSignOut() {
  return (
    <button
      type="button"
      className={landButtonClass()}
      onClick={async () => {
        await createLandClient().auth.signOut();
        window.location.href = "/login";
      }}
    >
      ออกจากระบบ
    </button>
  );
}

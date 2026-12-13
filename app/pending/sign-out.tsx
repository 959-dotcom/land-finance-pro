import { landButtonClass } from "@/app/components/LandScreen";

export default function PendingSignOut() {
  return (
    <form action="/auth/logout" method="post">
      <button type="submit" className={landButtonClass()}>
        ออกจากระบบ
      </button>
    </form>
  );
}

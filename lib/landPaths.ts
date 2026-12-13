/** เส้นทางของสมาชิกสัญญาที่ดิน */
export function isLandContractPath(pathname: string) {
  return pathname === "/contracts" || pathname.startsWith("/contracts/");
}

export function isLandBackupPath(pathname: string) {
  return pathname === "/settings/backup" || pathname.startsWith("/settings/backup/");
}

export function isLandValuationPath(pathname: string) {
  return pathname === "/valuation" || pathname.startsWith("/valuation/");
}

export function isLandProfilePath(pathname: string) {
  return pathname === "/profile" || pathname.startsWith("/profile/");
}

export function isLandMemberPath(pathname: string) {
  return pathname === "/dashboard" || isLandContractPath(pathname) || isLandBackupPath(pathname) || isLandValuationPath(pathname) || isLandProfilePath(pathname);
}

/** ไฟล์สาธารณะที่ต้องเปิดได้ก่อนเข้าสู่ระบบ เช่น ไอคอนและ service worker */
export function isLandAssetPath(pathname: string) {
  return (
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/icon" ||
    pathname === "/apple-icon" ||
    pathname.startsWith("/icons/")
  );
}

/** เส้นทางที่เปิดได้ก่อนมีเซสชัน รวม POST /api/register ซึ่ง proxy ต้องไม่เด้งไปหน้าเข้าสู่ระบบ */
export function isLandPublicPath(pathname: string) {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/register" ||
    pathname.startsWith("/register/") ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/api/register"
  );
}

export type LandProfileState = "found" | "missing" | "error";

export type LandAccessDecision = { allow: true } | { allow: false; redirectTo: string };

/**
 * ทางเข้า Land Finance Pro จากเซสชันและผลอ่าน land.profiles
 * ข้อผิดพลาดตอนอ่านโปรไฟล์ไม่นับว่าไม่มีสิทธิ์
 */
export function landAccessDecision(input: {
  pathname: string;
  signedIn: boolean;
  profile: LandProfileState;
  preview?: boolean;
}): LandAccessDecision {
  const { pathname, signedIn, profile, preview } = input;
  if (isLandAssetPath(pathname)) return { allow: true };

  if (isLandPublicPath(pathname)) {
    const authScreen = pathname === "/login" || pathname.startsWith("/login/") || pathname === "/register" || pathname.startsWith("/register/");
    if (signedIn && profile === "found" && authScreen) return { allow: false, redirectTo: "/dashboard" };
    return { allow: true };
  }

  if (!signedIn) {
    if (preview && isLandMemberPath(pathname)) return { allow: true };
    return { allow: false, redirectTo: "/login" };
  }

  if (profile === "found") {
    if (pathname === "/" || pathname === "/pending") return { allow: false, redirectTo: "/dashboard" };
    return { allow: true };
  }

  // อ่านโปรไฟล์ไม่สำเร็จ ไม่ส่งไปหน้าไม่มีสิทธิ์
  if (profile === "error") {
    if (pathname === "/" || pathname === "/pending") return { allow: false, redirectTo: "/dashboard" };
    return { allow: true };
  }

  if (pathname === "/pending") return { allow: true };
  return { allow: false, redirectTo: "/pending" };
}

export function signedOutEntry(_pathname?: string) {
  return "/login";
}

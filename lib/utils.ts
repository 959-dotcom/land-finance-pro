import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const hasEnvVars = Boolean(
  process.env.NEXT_PUBLIC_LAND_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_LAND_SUPABASE_PUBLISHABLE_KEY,
);

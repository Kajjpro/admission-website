/** The school's time zone. Meeting hours and reminders use it. */
export const TIME_ZONE = "Asia/Ulaanbaatar";

export const SITE_NAME = "Admissions Prep";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://admission-website-pi.vercel.app").replace(/\/$/, "");

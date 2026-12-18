import { serveDailyWallpaper } from "../../../../lib/daily-wallpaper";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return serveDailyWallpaper();
}

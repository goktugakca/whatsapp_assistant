import { sendDueFollowUps } from "@/lib/dm-followup";
import { getStore } from "@/lib/store";

// Saatlik: yanıtsız kalan konuşmalara ~23. saatte tek takip mesajı (lib/dm-followup.ts).
// Vercel Cron isteğe CRON_SECRET'ı Bearer olarak ekler.
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const report = await sendDueFollowUps({ store: await getStore() });
  console.info(`takip: ${report.sent} gönderildi, ${report.failed.length} hata`);
  return Response.json(report, { status: report.failed.length > 0 ? 500 : 200 });
}

import { z } from "zod";
import { defineTopic } from "@/features/notifications/lib/topic";

// System alerts for website administrators, raised by the notification worker itself.

const failingData = z.object({ channel: z.enum(["EMAIL", "PUSH"]) });

export const deliveryFailingTopic = defineTopic<z.infer<typeof failingData>>({
  key: "system.delivery_failing",
  category: "system",
  data: failingData,
  url: () => "/workspace/system",
  tag: (_subject, data) => `delivery-failing:${data.channel}`,
  render: (_locale, data) => ({
    title: data.channel === "EMAIL" ? "Email 通知持續寄送失敗" : "推播通知持續送達失敗",
    body: "有通知重試超過一天仍未送出，已放棄。請檢查寄信 Worker 或推播金鑰的設定。",
  }),
});

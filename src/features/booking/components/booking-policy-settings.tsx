import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Segmented } from "@/features/workspace/components/segmented";
import {
  getBookingPolicyFn,
  setBookingPolicyFn,
} from "@/features/booking/server/booking-policy.functions";
import { slotChoices, type SlotMinutes } from "@/features/booking/lib/time-selection";

const labels: Record<SlotMinutes, string> = { 15: "15 分鐘", 30: "30 分鐘", 60: "1 小時" };

/** 系統設定 › 預約規則 (website admins): the calendar's time unit, saved as it is chosen. */
export function BookingPolicySettings() {
  const [slot, setSlot] = useState<SlotMinutes | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    getBookingPolicyFn()
      .then((policy) => active && setSlot(policy.slotMinutes))
      .catch(() => active && setSlot(null));
    return () => {
      active = false;
    };
  }, []);

  const choose = async (value: SlotMinutes) => {
    const previous = slot;
    setSlot(value);
    setSaving(true);
    const result = await setBookingPolicyFn({ data: { slotMinutes: value } }).catch(() => null);
    setSaving(false);
    if (result?.ok) toast.success(`預約時間單位改為 ${labels[value]}`);
    else {
      setSlot(previous);
      toast.error("沒有儲存，請稍後再試。");
    }
  };

  return (
    <section aria-labelledby="booking-policy" className="grid gap-2">
      <h2 id="booking-policy" className="px-1 text-[13px] font-medium text-muted-foreground">
        預約規則
      </h2>
      <div className="grid gap-3 rounded-2xl bg-card px-4 py-4">
        <div>
          <p className="text-[15px] font-medium">時間單位</p>
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            在行事曆上拖曳、點選與「大家都有空」的建議時間都以這個單位對齊；已排定的行程不受影響。
          </p>
        </div>
        {slot === null ? (
          <div className="h-10 w-56 animate-pulse rounded-full bg-muted" aria-hidden />
        ) : (
          <Segmented
            label="預約時間單位"
            value={String(slot)}
            options={slotChoices.map((choice) => ({
              value: String(choice),
              label: labels[choice],
            }))}
            onChange={(value) => {
              if (!saving) void choose(Number(value) as SlotMinutes);
            }}
          />
        )}
      </div>
    </section>
  );
}

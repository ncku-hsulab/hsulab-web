import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { Section } from "@ncku-hsulab/ui/list";
import { Skeleton } from "@ncku-hsulab/ui/skeleton";
import {
  getBookingPolicyFn,
  setBookingPolicyFn,
} from "@/features/booking/server/booking-policy.functions";
import { slotChoices, type SlotMinutes } from "@/features/booking/lib/time-selection";

const labels: Record<SlotMinutes, string> = { 15: "15 分鐘", 30: "30 分鐘", 60: "1 小時" };

/** 系統 › 預約時間單位 (website admins): the calendar's time unit, saved as it is chosen. */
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
    if (!result?.ok) {
      setSlot(previous);
      toast.error("沒有儲存，請稍後再試。");
    }
  };

  return (
    <Section
      caption="預約時間單位"
      info="在行事曆上拖曳、點選與「大家都有空」的建議時間都以這個單位對齊；已排定的行程不受影響。"
    >
      {slot === null ? (
        <li className="px-4 py-3" aria-busy="true">
          <Skeleton className="h-6 w-40" />
        </li>
      ) : (
        <ChoiceRows
          name="booking-slot"
          value={String(slot)}
          options={slotChoices.map((choice) => ({
            value: String(choice),
            label: labels[choice],
            disabled: saving,
          }))}
          onChange={(value) => void choose(Number(value) as SlotMinutes)}
        />
      )}
    </Section>
  );
}

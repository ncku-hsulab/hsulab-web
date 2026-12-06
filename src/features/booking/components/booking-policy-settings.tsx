import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChoiceRows } from "@ncku-hsulab/ui/choice-rows";
import { Section } from "@ncku-hsulab/ui/list";
import { PageState } from "@ncku-hsulab/ui/loading";
import { ListSkeleton } from "@ncku-hsulab/ui/skeleton";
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
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getBookingPolicyFn()
      .then((policy) => active && setSlot(policy.slotMinutes))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attempt]);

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
    <PageState
      status={slot !== null ? "ready" : failed ? "error" : "loading"}
      skeleton={<ListSkeleton variant="value" caption="預約時間單位" rows={slotChoices.length} />}
      message="暫時讀不到預約時間單位。"
      onRetry={() => {
        setFailed(false);
        setAttempt((n) => n + 1);
      }}
    >
      {slot !== null && (
        <Section
          caption="預約時間單位"
          info="在行事曆上拖曳、點選與「大家都有空」的建議時間都以這個單位對齊；已排定的行程不受影響。"
        >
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
        </Section>
      )}
    </PageState>
  );
}

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@ariakit/react";
import {
  acceptBookingFn,
  addAvailabilityFn,
  addPersonalEventFn,
  cancelBookingFn,
  cancelPersonalEventFn,
  declineBookingFn,
  getCalendar,
  removeAvailabilityFn,
  requestBookingFn,
  withdrawBookingFn,
} from "./booking.functions";
import { freeBookingRanges } from "./booking-availability";
import { nextBookingRequestKey, type PendingBookingRequest } from "./booking-request-key";
import styles from "./calendar.module.css";
import { UiSelect } from "./ui-select";

type Calendar = Awaited<ReturnType<typeof getCalendar>>;
type ActionResult = { ok: true } | { ok: false; error: string };
type Tab = "calendar" | "incoming" | "outgoing" | "history" | "activity";
type Editor = "booking" | "personal" | "availability" | Calendar["events"][number] | null;
const messages: Record<string, string> = {
  CONFLICT: "時段或預約狀態已變動，請重新選擇。",
  FORBIDDEN: "登入或成員關聯已失效，請重新登入。",
  INVALID: "請確認日期、時間與內容。",
  NOT_FOUND: "這筆資料已不存在，請重新整理。",
  RATE_LIMIT: "這項操作已達目前上限，請稍後再試。",
  UNAVAILABLE: "暫時無法完成操作，請稍後再試。",
};
const statusNames: Record<string, string> = {
  WITHDRAWN: "已撤回",
  DECLINED: "已婉拒",
  CANCELED: "已取消",
  EXPIRED: "已逾期",
  ENDED: "已結束",
  REQUESTED: "收到預約請求",
  CONFIRMED: "預約已確認",
};
function localInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
function shiftDay(date: Date, count: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
}
function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat("zh-TW", { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}
function timeLabel(date: Date): string {
  return new Intl.DateTimeFormat("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function firstCalendarDay(date: string, view: "week" | "day"): Date {
  const day = new Date(`${date}T00:00:00`);
  return view === "week" ? shiftDay(day, -((day.getDay() + 6) % 7)) : day;
}

export function WorkspaceCalendar() {
  const [calendar, setCalendar] = useState<Calendar | null>(null);
  const [date, setDate] = useState(() => localInput(new Date()).slice(0, 10));
  const [view, setView] = useState<"week" | "day">("week");
  const [tab, setTab] = useState<Tab>("calendar");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [search, setSearch] = useState("");
  const [editor, setEditor] = useState<Editor>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [timeZone, setTimeZone] = useState("");
  const [now, setNow] = useState(() => new Date());
  const pendingRequest = useRef<PendingBookingRequest | null>(null);
  const selectedWindow = useRef<{ start: Date; end: Date } | null>(null);
  const generation = useRef(0);
  const actionPending = useRef(false);
  const timeline = useRef<HTMLDivElement>(null);
  const firstDay = firstCalendarDay(date, view);
  const days = Array.from({ length: view === "week" ? 7 : 1 }, (_, index) =>
    shiftDay(firstDay, index),
  );
  const endsAt = shiftDay(firstDay, days.length).toISOString();
  const recipient = calendar?.recipients.find((member) => member.id === recipientId);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    try {
      const from = firstCalendarDay(date, view);
      const startsAt = from.toISOString();
      const endsAt = shiftDay(from, view === "week" ? 7 : 1).toISOString();
      const next = await getCalendar({ data: { startsAt, endsAt } });
      if (current !== generation.current) return false;
      setCalendar(next);
      setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setNow(new Date());
      return true;
    } catch {
      if (current === generation.current) {
        setCalendar(null);
        setMessage("無法取得行事曆；請確認登入狀態並重試。");
      }
      return false;
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }, [date, view]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);
  useEffect(() => {
    if (!loading && timeline.current) timeline.current.scrollTop = 8 * 48;
  }, [loading, tab, view]);

  async function run(action: () => Promise<ActionResult>, success: string): Promise<boolean> {
    if (actionPending.current) return false;
    actionPending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const result = await action();
      if (!result.ok) {
        if (result.error === "CONFLICT") await refresh();
        setMessage(messages[result.error] ?? messages.UNAVAILABLE);
        return false;
      }
      const updated = await refresh();
      setMessage(updated ? success : `${success} 最新行事曆讀取失敗，請重試。`);
      return true;
    } catch {
      setMessage(messages.UNAVAILABLE);
      return false;
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }

  function openForm(kind: "booking" | "personal" | "availability", from?: Date, to?: Date) {
    const next =
      from ??
      new Date(
        Math.max(
          new Date(`${date}T09:00:00`).getTime(),
          Math.ceil((new Date().getTime() + 3_600_000) / 900_000) * 900_000,
        ),
      );
    const finish = to ?? new Date(next.getTime() + 1_800_000);
    selectedWindow.current = { start: next, end: finish };
    setStart(localInput(next));
    setEnd(localInput(finish));
    setMessage("");
    setEditor(kind);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    // Preserve the selected instant during repeated DST hours; reject nonexistent local times.
    const selected = selectedWindow.current;
    const from =
      selected && localInput(selected.start) === start ? selected.start : new Date(start);
    const to = selected && localInput(selected.end) === end ? selected.end : new Date(end);
    if (
      !Number.isFinite(from.getTime()) ||
      !Number.isFinite(to.getTime()) ||
      from >= to ||
      localInput(from) !== start ||
      localInput(to) !== end
    ) {
      setMessage(messages.INVALID);
      return;
    }
    const window = { startsAt: from.toISOString(), endsAt: to.toISOString(), timeZone };
    let action: () => Promise<ActionResult>;
    let success: string;
    if (editor === "booking") {
      if (
        !recipient ||
        !recipient.availability.some(
          (range) => range.startsAt <= window.startsAt && range.endsAt >= window.endsAt,
        )
      ) {
        setMessage("請選擇雙方可預約範圍內的時間。");
        return;
      }
      const purpose = String(fields.get("purpose") ?? "").trim();
      const location = String(fields.get("location") ?? "").trim();
      const fingerprint = JSON.stringify([recipientId, window, purpose, location]);
      pendingRequest.current = nextBookingRequestKey(pendingRequest.current, fingerprint);
      const requestKey = pendingRequest.current.key;
      action = () =>
        requestBookingFn({ data: { ...window, recipientId, requestKey, purpose, location } });
      success = "預約請求已送出，待對方確認。";
    } else if (editor === "availability") {
      action = () => addAvailabilityFn({ data: window });
      success = "已更新限定可約時段。";
    } else {
      action = () =>
        addPersonalEventFn({
          data: { ...window, title: String(fields.get("purpose") ?? "").trim() },
        });
      success = "私人行程已加入，其他成員只會看到忙碌時間。";
    }
    void run(action, success).then((ok) => {
      if (ok) {
        if (editor === "booking") {
          pendingRequest.current = null;
          setTab("outgoing");
        }
        setEditor(null);
      }
    });
  }

  const ownBusy = (calendar?.events ?? []).map((event) => ({
    startsAt: new Date(event.startsAt),
    endsAt: new Date(event.endsAt),
  }));
  const free = recipient
    ? recipient.availability.map((range) => ({
        startsAt: new Date(range.startsAt),
        endsAt: new Date(range.endsAt),
      }))
    : recipientId
      ? []
      : freeBookingRanges(
          {
            startsAt: new Date(Math.max(firstDay.getTime(), now.getTime())),
            endsAt: new Date(endsAt),
          },
          ownBusy,
        );
  const today = localInput(now).slice(0, 10);
  const minDate = localInput(shiftDay(now, -364)).slice(0, 10);
  const maxDate = localInput(shiftDay(now, 359)).slice(0, 10);

  if (!calendar && loading) return <output className={styles.empty}>正在讀取行事曆…</output>;

  return (
    <div className={styles.calendar}>
      {message && !editor && <output className={styles.message}>{message}</output>}
      <div className={styles.layout}>
        <aside className={styles.people} aria-label="選擇行事曆成員">
          <button
            type="button"
            className={!recipientId ? styles.selected : ""}
            aria-pressed={!recipientId}
            onClick={() => {
              setRecipientId("");
              setTab("calendar");
            }}
          >
            我的行事曆
          </button>
          <label className={styles.search}>
            找人預約
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜尋姓名或職稱"
            />
          </label>
          <div className={styles.personList}>
            {calendar?.recipients
              .filter((member) =>
                `${member.displayName} ${member.title ?? ""}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((member) => (
                <button
                  key={member.id}
                  type="button"
                  aria-pressed={recipientId === member.id}
                  className={recipientId === member.id ? styles.selected : ""}
                  onClick={() => {
                    setRecipientId(member.id);
                    setTab("calendar");
                  }}
                >
                  <span className={styles.avatar} aria-hidden="true">
                    {member.displayName.slice(0, 1)}
                  </span>
                  <span>
                    <strong>{member.displayName}</strong>
                    <small>{member.title || "成員"}</small>
                  </span>
                </button>
              ))}
            {!loading &&
              calendar &&
              !calendar.recipients.some((member) =>
                `${member.displayName} ${member.title ?? ""}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              ) && (
                <p className={styles.muted}>
                  {search ? "找不到符合的成員。" : "目前沒有其他公開成員。"}
                </p>
              )}
          </div>
          <button
            type="button"
            onClick={() => openForm("availability")}
            disabled={!calendar || loading || busy}
          >
            我的可約設定
          </button>
          <p className={styles.muted}>預設可預約，已確認行程會自動保留為忙碌。</p>
        </aside>
        <section className={styles.main} aria-label="行事曆與預約">
          <nav className={styles.tabs} aria-label="行事曆檢視">
            {(
              [
                ["calendar", "行事曆"],
                [
                  "incoming",
                  `收到的預約${calendar?.incoming.length ? ` (${calendar.incoming.length})` : ""}`,
                ],
                [
                  "outgoing",
                  `已送出${calendar?.outgoing.length ? ` (${calendar.outgoing.length})` : ""}`,
                ],
                ["history", "歷史"],
                ["activity", "動態"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                className={tab === key ? styles.activeTab : ""}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === "calendar" && (
            <>
              <div className={styles.toolbar}>
                <div className={styles.heading}>
                  <h2>{recipient?.displayName ?? (recipientId ? "成員行事曆" : "我的行事曆")}</h2>
                  <span>{recipient ? "選擇雙方有空的時間" : "點選時間新增私人行程"}</span>
                </div>
                <div className={styles.controls}>
                  <button
                    type="button"
                    aria-label={view === "week" ? "上一週" : "前一天"}
                    disabled={
                      busy || localInput(shiftDay(firstDay, -days.length)).slice(0, 10) < minDate
                    }
                    onClick={() =>
                      setDate(localInput(shiftDay(firstDay, -days.length)).slice(0, 10))
                    }
                  >
                    ‹
                  </button>
                  <button type="button" onClick={() => setDate(today)} disabled={busy}>
                    今天
                  </button>
                  <button
                    type="button"
                    aria-label={view === "week" ? "下一週" : "後一天"}
                    disabled={
                      busy || localInput(shiftDay(firstDay, days.length)).slice(0, 10) > maxDate
                    }
                    onClick={() =>
                      setDate(localInput(shiftDay(firstDay, days.length)).slice(0, 10))
                    }
                  >
                    ›
                  </button>
                  <input
                    aria-label="選擇日期"
                    type="date"
                    min={minDate}
                    max={maxDate}
                    value={date}
                    disabled={busy}
                    onChange={(event) => {
                      if (event.target.value && event.target.validity.valid)
                        setDate(event.target.value);
                    }}
                  />
                  <UiSelect
                    aria-label="日或週檢視"
                    value={view}
                    disabled={busy}
                    onValueChange={(value) => setView(value === "day" ? "day" : "week")}
                    options={[
                      { value: "week", label: "週" },
                      { value: "day", label: "日" },
                    ]}
                  />
                </div>
              </div>
              <div className={styles.legend}>
                <span>{timeZone || "裝置時區"}</span>
                <span>綠色：可選時間</span>
                <span>灰色：忙碌或未開放</span>
                <button
                  type="button"
                  disabled={!calendar || loading || busy}
                  onClick={() => openForm(recipientId ? "booking" : "personal")}
                >
                  {recipientId ? "指定預約時間" : "新增行程"}
                </button>
              </div>
              {recipient?.restrictedHours && (
                <p className={styles.notice}>此成員已限定可約時段；僅顯示雙方皆有空的時間。</p>
              )}
              {recipientId && !loading && !recipient && calendar && (
                <p className={styles.notice}>此成員目前不在可預約清單，請選擇其他成員。</p>
              )}
              {recipient && !loading && recipient.availability.length === 0 && (
                <p className={styles.notice}>
                  這段日期沒有雙方可約時間，可切換日期或選擇其他成員。
                </p>
              )}
            </>
          )}
          {loading ? (
            <output className={styles.empty}>正在讀取行事曆…</output>
          ) : !calendar ? (
            <div className={styles.empty}>
              <p>行事曆暫時無法讀取。</p>
              <button type="button" onClick={() => void refresh()}>
                重試
              </button>
            </div>
          ) : tab === "calendar" ? (
            <div
              className={styles.scroll}
              ref={timeline}
              // Keyboard users must be able to scroll past disabled/past slots.
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
              // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
              role="region"
              aria-label="全天時間表，可捲動查看"
            >
              <div
                className={`${styles.week} ${view === "day" ? styles.dayView : ""}`}
                style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(90px, 1fr))` }}
              >
                <div className={styles.dayHeading}>時間</div>
                {days.map((day) => (
                  <div
                    className={styles.dayHeading}
                    key={day.toISOString()}
                    data-today={localInput(day).slice(0, 10) === today}
                  >
                    <span>
                      {new Intl.DateTimeFormat("zh-TW", { weekday: "short" }).format(day)}
                    </span>
                    <strong>
                      {day.getMonth() + 1}/{day.getDate()}
                    </strong>
                  </div>
                ))}
                <div className={styles.hours}>
                  {Array.from({ length: 24 }, (_, hour) => (
                    <span key={hour}>{String(hour).padStart(2, "0")}:00</span>
                  ))}
                </div>
                {days.map((day) => {
                  const next = shiftDay(day, 1);
                  const span = next.getTime() - day.getTime();
                  const intervals = Math.round(span / 1_800_000);
                  const events = !recipientId
                    ? calendar.events.filter(
                        (event) => new Date(event.startsAt) < next && new Date(event.endsAt) > day,
                      )
                    : [];
                  return (
                    <div className={styles.dayColumn} key={day.toISOString()}>
                      {Array.from({ length: intervals }, (_, index) => {
                        const slotStart = new Date(day.getTime() + index * 1_800_000);
                        const slotEnd = new Date(slotStart.getTime() + 1_800_000);
                        const available = free
                          .map((range) => ({
                            startsAt: new Date(
                              Math.max(range.startsAt.getTime(), slotStart.getTime()),
                            ),
                            endsAt: new Date(Math.min(range.endsAt.getTime(), slotEnd.getTime())),
                          }))
                          .find(
                            (range) => range.endsAt.getTime() - range.startsAt.getTime() >= 900_000,
                          );
                        const occupied = (recipient?.busy ?? calendar.events).some(
                          (event) =>
                            new Date(event.startsAt) < slotEnd &&
                            new Date(event.endsAt) > slotStart,
                        );
                        return (
                          <button
                            type="button"
                            key={slotStart.toISOString()}
                            className={styles.slot}
                            style={{ height: `${100 / intervals}%` }}
                            disabled={!available || busy}
                            data-open={Boolean(available)}
                            aria-label={`${formatDate(available?.startsAt ?? slotStart)}，${available ? (recipient ? `預約 ${recipient.displayName}` : "新增私人行程") : occupied ? "忙碌" : "不可選"}`}
                            onClick={() => {
                              if (available)
                                openForm(
                                  recipient ? "booking" : "personal",
                                  available.startsAt,
                                  available.endsAt,
                                );
                            }}
                          >
                            <span data-clock-change={intervals !== 48}>
                              {intervals !== 48 ? `${timeLabel(slotStart)} ` : ""}
                              {occupied
                                ? "忙碌"
                                : available && intervals === 48
                                  ? timeLabel(available.startsAt)
                                  : ""}
                            </span>
                          </button>
                        );
                      })}
                      {events.map((event) => {
                        const from = Math.max(new Date(event.startsAt).getTime(), day.getTime());
                        const to = Math.min(new Date(event.endsAt).getTime(), next.getTime());
                        return (
                          <button
                            type="button"
                            key={event.id}
                            className={styles.event}
                            style={{
                              top: `${((from - day.getTime()) / span) * 100}%`,
                              height: `${((to - from) / span) * 100}%`,
                            }}
                            onClick={() => {
                              setMessage("");
                              setEditor(event);
                            }}
                            aria-label={`${event.purpose ?? event.title ?? "私人行程"}，${formatDate(event.startsAt)}，查看詳情`}
                          >
                            <strong>{event.purpose ?? event.title ?? "私人行程"}</strong>
                            <span>
                              {timeLabel(new Date(event.startsAt))}–
                              {timeLabel(new Date(event.endsAt))}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={styles.listPanel}>
              {(tab === "incoming" || tab === "outgoing") && (
                <>
                  <h2>{tab === "incoming" ? "收到的預約" : "我送出的預約"}</h2>
                  {(tab === "incoming" ? calendar.incoming : calendar.outgoing).length === 0 && (
                    <p className={styles.empty}>
                      {tab === "incoming" ? "目前沒有待回覆的預約。" : "目前沒有等待回覆的請求。"}
                    </p>
                  )}
                  <ul className={styles.list}>
                    {(tab === "incoming" ? calendar.incoming : calendar.outgoing).map((booking) => (
                      <li key={booking.id}>
                        <div>
                          <strong>{booking.purpose}</strong>
                          <p>
                            {"from" in booking ? `來自 ${booking.from}` : `等待 ${booking.to} 回覆`}
                            {booking.location ? ` · ${booking.location}` : ""}
                          </p>
                          <p>
                            {formatDate(booking.startsAt)} — {formatDate(booking.endsAt)}
                          </p>
                          <small>回覆期限：{formatDate(booking.expiresAt)}</small>
                        </div>
                        <div className={styles.actions}>
                          {tab === "incoming" ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                className={styles.primary}
                                onClick={() =>
                                  void run(
                                    () => acceptBookingFn({ data: { bookingId: booking.id } }),
                                    "預約已確認，雙方行事曆已更新。",
                                  )
                                }
                              >
                                接受
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void run(
                                    () => declineBookingFn({ data: { bookingId: booking.id } }),
                                    "已婉拒預約。",
                                  )
                                }
                              >
                                婉拒
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void run(
                                  () => withdrawBookingFn({ data: { bookingId: booking.id } }),
                                  "已撤回預約。",
                                )
                              }
                            >
                              撤回請求
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {tab === "history" && (
                <>
                  <h2>近期預約紀錄</h2>
                  <p className={styles.muted}>最近 20 筆已完成或終止的預約。</p>
                  <ul className={styles.list}>
                    {calendar.history.map((booking) => (
                      <li key={booking.id}>
                        <div>
                          <strong>{booking.purpose}</strong>
                          <p>
                            與 {booking.otherMember} · {formatDate(booking.startsAt)}
                          </p>
                        </div>
                        <span>{statusNames[booking.status] ?? booking.status}</span>
                      </li>
                    ))}
                  </ul>
                  {calendar.history.length === 0 && <p className={styles.empty}>尚無預約紀錄。</p>}
                </>
              )}
              {tab === "activity" && (
                <>
                  <h2>近期預約動態</h2>
                  <ul className={styles.list}>
                    {calendar.notifications.map((item) => (
                      <li key={item.id}>
                        <div>
                          <strong>{statusNames[item.kind] ?? item.kind}</strong>
                          <p>{formatDate(item.createdAt)}</p>
                        </div>
                        <small>
                          {item.delivery === "sent" ? "Email 已送出" : "Email 尚未寄送"}
                        </small>
                      </li>
                    ))}
                  </ul>
                  {calendar.notifications.length === 0 && (
                    <p className={styles.empty}>尚無預約動態。</p>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>
      <p className={styles.footnote}>
        預約須經對方確認。Email 寄送尚未啟用；ICS 為快照，取消後須自行更新外部行事曆。
      </p>
      <Dialog
        className={`${styles.calendar} ${styles.dialog}`}
        open={editor !== null}
        unmountOnHide
        backdrop={<div className={styles.backdrop} />}
        hideOnEscape={!busy}
        hideOnInteractOutside={false}
        aria-labelledby="calendar-editor-title"
        onClose={(event) => {
          if (busy) event.preventDefault();
          else setEditor(null);
        }}
      >
        <div className={styles.dialogHeading}>
          <h2 id="calendar-editor-title">
            {editor === "booking"
              ? `預約 ${recipient?.displayName ?? "成員"}`
              : editor === "personal"
                ? "新增私人行程"
                : editor === "availability"
                  ? "我的可約設定"
                  : "行程詳情"}
          </h2>
          <button type="button" disabled={busy} aria-label="關閉" onClick={() => setEditor(null)}>
            ×
          </button>
        </div>
        {message && <output className={styles.message}>{message}</output>}
        {typeof editor === "string" ? (
          <>
            {editor === "availability" && (
              <>
                <p className={styles.muted}>
                  未設定時預設可約。新增後，僅在尚未結束的限定時段內接受預約；全部移除或到期後恢復預設。忙碌行程仍會扣除。
                </p>
                <ul className={styles.list}>
                  {calendar?.availability.map((range) => (
                    <li key={range.id}>
                      <span>
                        {formatDate(range.startsAt)} — {formatDate(range.endsAt)}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => removeAvailabilityFn({ data: { id: range.id } }),
                            "已移除限定時段。",
                          )
                        }
                      >
                        移除
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <form className={styles.form} onSubmit={submit} key={editor}>
              <fieldset disabled={busy}>
                <label>
                  開始
                  <input
                    type="datetime-local"
                    required
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                  />
                </label>
                <label>
                  結束
                  <input
                    type="datetime-local"
                    required
                    min={start}
                    max={
                      start && editor === "booking" && Number.isFinite(new Date(start).getTime())
                        ? localInput(new Date(new Date(start).getTime() + 3_600_000))
                        : undefined
                    }
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                  />
                </label>
                {editor !== "availability" && (
                  <label>
                    {editor === "booking" ? "目的" : "標題"}
                    <input name="purpose" required maxLength={200} />
                  </label>
                )}
                {editor === "booking" && (
                  <label>
                    地點或線上會議連結（選填）
                    <input name="location" maxLength={300} />
                  </label>
                )}
                <p className={styles.muted}>
                  {timeZone} ·{" "}
                  {editor === "booking"
                    ? "至少一小時後，最遠 90 天，單次最多一小時。"
                    : editor === "availability"
                      ? "至少一小時後，最遠 90 天，單段最多 12 小時。"
                      : "僅自己可見標題，單次最多 24 小時。"}
                </p>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={loading || (editor === "booking" && !recipient)}
                >
                  {busy
                    ? "處理中…"
                    : editor === "booking"
                      ? "送出預約請求"
                      : editor === "availability"
                        ? "新增限定時段"
                        : "加入我的行事曆"}
                </button>
              </fieldset>
            </form>
          </>
        ) : (
          editor && (
            <div className={styles.details}>
              <h3>{editor.purpose ?? editor.title ?? "私人行程"}</h3>
              <p>
                {formatDate(editor.startsAt)} — {formatDate(editor.endsAt)}
              </p>
              <p>
                {editor.otherMember ? `與 ${editor.otherMember}` : "標題僅自己可見"}
                {editor.location ? ` · ${editor.location}` : ""}
              </p>
              <div className={styles.actions}>
                {editor.bookingId && (
                  <a href={`/booking-ics/${encodeURIComponent(editor.bookingId)}`}>下載 ICS</a>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const current = editor;
                    void run(
                      () =>
                        current.bookingId
                          ? cancelBookingFn({ data: { bookingId: current.bookingId } })
                          : cancelPersonalEventFn({ data: { eventId: current.id } }),
                      "行程已取消。",
                    ).then((ok) => {
                      if (ok) setEditor(null);
                    });
                  }}
                >
                  取消{editor.bookingId ? "預約" : "私人行程"}
                </button>
              </div>
            </div>
          )
        )}
      </Dialog>
    </div>
  );
}

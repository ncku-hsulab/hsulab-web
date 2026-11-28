-- hsulab:online-safe (expand only: a new column with a constant default; older code ignores it)
-- 個人設定 › 行事曆偏好 › 讓實驗室成員查看我的行事曆. Members without a settings row share too.
ALTER TABLE "BookingSettings" ADD COLUMN "shareCalendar" BOOLEAN NOT NULL DEFAULT true;

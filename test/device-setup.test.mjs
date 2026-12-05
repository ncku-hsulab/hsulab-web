import assert from "node:assert/strict";
import { test } from "node:test";
import {
  deniedGuide,
  deviceContext,
  inAppBrowser,
  inAppName,
  inAppTitle,
  installGuide,
  installMethod,
  pushStep,
} from "../src/features/device-setup/lib/device-setup.ts";

const ua = {
  iosSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  iosChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macSafari:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  macChrome:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  winEdge:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  winFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  androidChrome:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  samsung:
    "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
  lineIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0",
  lineAndroid:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Line/14.19.1/IAB",
  facebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.38.105;FBBV/1;FBDV/iPhone16,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1]",
  instagram:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 357.0.0.25.101 Android",
  messenger:
    "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/MESSENGER;FBAV/480.0.0.47.109;]",
  wechat:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54(0x18003637) NetType/WIFI Language/zh_TW",
};

test("the platform and browser come from the user agent, iPadOS included", () => {
  assert.deepEqual(deviceContext(ua.iosSafari, 5), {
    platform: "ios",
    browser: "safari",
    inApp: null,
    mac: false,
  });
  assert.equal(deviceContext(ua.iosChrome, 5).browser, "chrome");
  assert.equal(deviceContext(ua.ipad, 5).platform, "ios");
  assert.deepEqual(deviceContext(ua.macSafari, 0), {
    platform: "desktop",
    browser: "safari",
    inApp: null,
    mac: true,
  });
  assert.equal(deviceContext(ua.macChrome, 0).browser, "chrome");
  assert.equal(deviceContext(ua.winEdge, 0).browser, "edge");
  assert.equal(deviceContext(ua.winFirefox, 0).browser, "firefox");
  assert.equal(deviceContext(ua.androidChrome, 5).platform, "android");
  assert.equal(deviceContext(ua.androidChrome, 5).browser, "chrome");
  assert.equal(deviceContext(ua.samsung, 5).browser, "samsung");
});

test("in-app browsers of LINE, Facebook, Instagram, Messenger and WeChat are recognised", () => {
  assert.equal(inAppBrowser(ua.lineIos), "line");
  assert.equal(inAppBrowser(ua.lineAndroid), "line");
  assert.equal(inAppBrowser(ua.facebook), "facebook");
  assert.equal(inAppBrowser(ua.instagram), "instagram");
  assert.equal(inAppBrowser(ua.messenger), "messenger");
  assert.equal(inAppBrowser(ua.wechat), "wechat");
  for (const agent of [ua.iosSafari, ua.iosChrome, ua.macChrome, ua.androidChrome, ua.samsung])
    assert.equal(inAppBrowser(agent), null);
  assert.equal(inAppTitle(deviceContext(ua.lineIos, 5)), "用 Safari 開啟");
  assert.equal(inAppTitle(deviceContext(ua.lineAndroid, 5)), "用 Chrome 開啟");
});

test("installing: standalone means installed, the browser's sheet wins, else the platform's steps", () => {
  const idle = { standalone: false, canPrompt: false, installed: false };
  const ios = deviceContext(ua.iosSafari, 5);
  const android = deviceContext(ua.androidChrome, 5);
  assert.equal(installMethod(ios, { ...idle, standalone: true }), "done");
  assert.equal(installMethod(android, { ...idle, installed: true }), "done");
  assert.equal(installMethod(android, { ...idle, canPrompt: true }), "prompt");
  assert.equal(installMethod(deviceContext(ua.winEdge, 0), { ...idle, canPrompt: true }), "prompt");
  assert.equal(installMethod(ios, idle), "ios-share");
  assert.equal(installMethod(deviceContext(ua.iosChrome, 5), idle), "ios-share");
  assert.equal(installMethod(android, idle), "android-menu");
  assert.equal(installMethod(deviceContext(ua.macChrome, 0), idle), "desktop-button");
  assert.equal(installMethod(deviceContext(ua.macSafari, 0), idle), "mac-dock");
  assert.equal(installMethod(deviceContext(ua.winFirefox, 0), idle), "unavailable");
  assert.equal(installMethod(deviceContext(ua.lineIos, 5), idle), "unavailable");

  assert.match(installGuide("ios-share", ios)[0].text, /下方工具列/);
  assert.match(installGuide("ios-share", deviceContext(ua.iosChrome, 5))[0].text, /網址列旁/);
  assert.match(installGuide("ios-share", ios)[1].text, /加入主畫面/);
  assert.equal(installGuide("prompt", android).length, 0);
});

test("notifications: skipped when on or impossible, re-enable steps when blocked", () => {
  const base = { capability: "supported", hasKey: true, subscribed: false };
  assert.equal(pushStep(base), "ask");
  assert.equal(pushStep({ ...base, subscribed: true }), "done");
  assert.equal(pushStep({ ...base, capability: "denied" }), "denied");
  assert.equal(pushStep({ ...base, capability: "install-first" }), "install-first");
  assert.equal(pushStep({ ...base, capability: "unsupported" }), "unavailable");
  assert.equal(pushStep({ ...base, hasKey: false }), "unavailable");

  assert.match(deniedGuide(deviceContext(ua.iosSafari, 5), true)[0].text, /「設定」/);
  assert.match(deniedGuide(deviceContext(ua.androidChrome, 5), true)[0].text, /應用程式資訊/);
  assert.match(deniedGuide(deviceContext(ua.androidChrome, 5), false)[0].text, /網址列/);
  assert.match(deniedGuide(deviceContext(ua.macSafari, 0), false)[0].text, /Safari/);
  assert.match(deniedGuide(deviceContext(ua.winFirefox, 0), false)[1].text, /已封鎖/);
});

test("the social app behind a built-in browser is named", () => {
  assert.equal(inAppName(deviceContext(ua.lineIos, 5).inApp), "LINE");
});

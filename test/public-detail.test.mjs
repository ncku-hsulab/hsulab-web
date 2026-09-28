import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  bodyParagraphs,
  detailDescription,
} from "../src/features/content/server/public-detail.functions.ts";

test("plain text body keeps paragraphs and does not interpret markup", () => {
  const body = "第一段\r\n第二行\r\n\r\n<script>alert(1)</script>";
  assert.deepEqual(bodyParagraphs(body), ["第一段\n第二行", "<script>alert(1)</script>"]);
  assert.equal(detailDescription("標題", body), "第一段 第二行 <script>alert(1)</script>");
  assert.equal(detailDescription("標題", " \n "), "標題");
  const html = renderToStaticMarkup(createElement("p", null, bodyParagraphs(body)[1]));
  assert.equal(html, "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanUrl, linkSite, titleFromUrl } from "../kinds.ts";

test("addresses are tidied, and only web addresses are kept", () => {
  assert.equal(cleanUrl(" docs.google.com/spreadsheets/d/abc/edit "), "https://docs.google.com/spreadsheets/d/abc/edit");
  assert.equal(cleanUrl("http://example.com/a"), "http://example.com/a");
  assert.equal(cleanUrl("javascript:alert(1)"), null);
  assert.equal(cleanUrl("file:///C:/Jobs/schedule.xlsx"), null);
  assert.equal(cleanUrl("cable schedule"), null);
  assert.equal(cleanUrl("not-a-site"), null);
  assert.equal(cleanUrl(""), null);
});

test("the site is known from the address", () => {
  assert.equal(linkSite("https://docs.google.com/spreadsheets/d/1AbC/edit#gid=0"), "google-sheets");
  assert.equal(linkSite("https://docs.google.com/document/d/1AbC/edit"), "google-docs");
  assert.equal(linkSite("https://docs.google.com/presentation/d/1AbC/edit"), "google-slides");
  assert.equal(linkSite("https://drive.google.com/file/d/1AbC/view"), "google-drive");
  assert.equal(linkSite("https://1drv.ms/x/s!AbC"), "onedrive");
  assert.equal(linkSite("https://sparkyco.sharepoint.com/:x:/s/jobs/AbC"), "sharepoint");
  assert.equal(linkSite("https://www.dropbox.com/scl/fi/abc/Points-list.pdf?dl=0"), "dropbox");
  assert.equal(linkSite("https://www.clipsal.com/products/abc"), "web");
});

test("a starting name comes from a file name in the address, never from Google's ids", () => {
  assert.equal(titleFromUrl("https://docs.google.com/spreadsheets/d/1AbCdEf/edit"), "");
  assert.equal(titleFromUrl("https://www.dropbox.com/scl/fi/abc/Points_list_L3.pdf?dl=0"), "Points list L3");
  assert.equal(titleFromUrl("https://example.com/files/Cable%20schedule%20rev%20B.xlsx"), "Cable schedule rev B");
  assert.equal(titleFromUrl("https://example.com/"), "");
});

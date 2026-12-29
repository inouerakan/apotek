import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Combobox } from "../src/components/ui/Combobox";
import { dismissToast, useToast } from "../src/utils/notify";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
const item = (barcode) => ({ id: barcode, name: `Obat ${barcode}`, barcode });
const isExact = (medicine, text) => medicine.barcode === text;

let root;
let container;
let waiting;
let onSelect;
let toast;

const search = (text) => new Promise((resolve) => waiting.push({ text, resolve }));
const input = () => container.querySelector("input");
const type = (text) => act(() => { setValue.call(input(), text); input().dispatchEvent(new Event("input", { bubbles: true })); });
const enter = () => act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
const scan = (code) => { type(code); enter(); };
/** Server menjawab semua pencarian `text`. */
const answer = (text, data) => act(async () => { for (const entry of waiting.filter((one) => one.text === text)) entry.resolve({ ok: true, data }); });

function open(props) {
  function Probe() {
    toast = useToast();
    return <Combobox placeholder="Cari" search={search} isExact={isExact} onSelect={onSelect} {...props} />;
  }
  act(() => root.render(<Probe />));
}

beforeEach(() => {
  waiting = [];
  onSelect = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => { root.unmount(); dismissToast(); });
  container.remove();
});

it("dua pindaian beruntun sama-sama masuk walau jawaban pertama datang belakangan", async () => {
  open({ clearOnEnter: true });
  scan("111");
  expect(input().value).toBe("");
  scan("222");
  await answer("222", [item("222")]);
  await answer("111", [item("111")]);
  expect(onSelect.mock.calls.map(([medicine]) => medicine.id)).toEqual(["222", "111"]);
  expect(input().value).toBe("");
});

it("kode yang tidak dikenal tidak pernah hilang diam-diam", async () => {
  open({ clearOnEnter: true });
  scan("999");
  await answer("999", []);
  expect(input().value).toBe("999");

  scan("999");
  type("22");
  await answer("999", []);
  expect(input().value).toBe("22");
  expect(toast).toMatchObject({ tone: "error", message: expect.stringContaining("“999” belum ditambahkan") });
  expect(onSelect).not.toHaveBeenCalled();
});

it("di formulir, teks yang dilanjutkan selama pencarian tidak ditimpa", async () => {
  open({});
  scan("para");
  type("paramex");
  await answer("para", [item("1")]);
  expect(input().value).toBe("paramex");
  expect(onSelect).not.toHaveBeenCalled();
});

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasUnsettledTransaction, useTransaction } from "../src/hooks/useApp";
import { session } from "../src/services/session";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const LOST = { ok: false, uncertain: true, error: "Jawaban server tidak diterima." };
const DONE = { ok: true, data: { receipt_no: "TRX-1" } };

let roots;
let send;

/** Layar yang memakai useTransaction; `current` selalu berisi hasil render terakhir. */
function openScreen() {
  const screen = {};
  function Probe() {
    screen.current = useTransaction("uji", send);
    return null;
  }
  const root = createRoot(document.createElement("div"));
  act(() => root.render(<Probe />));
  screen.close = () => act(() => root.unmount());
  screen.submit = (payload) => act(async () => { await screen.current.submit(payload); });
  roots.push(root);
  return screen;
}

const signInAs = (id) => session.startDemo({ id, permissions: [] });

beforeEach(() => {
  roots = [];
  send = vi.fn();
  signInAs("pengguna-1");
});
afterEach(() => {
  signInAs(`pengguna-${Math.random()}`);
  for (const root of roots) act(() => root.unmount());
});

describe("transaksi yang hasilnya belum pasti", () => {
  it("mengirim isi dan kunci yang sama sampai hasilnya jelas", async () => {
    const screen = openScreen();
    send.mockResolvedValueOnce(LOST);
    await screen.submit({ total: 500 });
    expect(screen.current).toMatchObject({ uncertain: true, pending: false });

    send.mockResolvedValueOnce(DONE);
    await screen.submit({ total: 999 });
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
    expect(send.mock.calls[0][0]).toEqual({ total: 500 });
    expect(screen.current).toMatchObject({ uncertain: false, error: null });
    expect(hasUnsettledTransaction()).toBe(false);

    send.mockResolvedValueOnce(DONE);
    await screen.submit({ total: 700 });
    expect(send.mock.calls[2][1]).not.toBe(send.mock.calls[0][1]);
  });

  it.each([401, 408, 429, 500, 503])("tetap belum pasti bila percobaan ulang dijawab %i", async (status) => {
    const screen = openScreen();
    send.mockResolvedValueOnce(LOST);
    await screen.submit({ total: 500 });
    send.mockResolvedValueOnce({ ok: false, status, error: "Coba lagi nanti." });
    await screen.submit();
    expect(screen.current.uncertain).toBe(true);
    send.mockResolvedValueOnce(DONE);
    await screen.submit();
    expect(new Set(send.mock.calls.map(([, key]) => key)).size).toBe(1);
  });

  it("selesai bila server menolak isinya", async () => {
    const screen = openScreen();
    send.mockResolvedValueOnce(LOST);
    await screen.submit({ total: 500 });
    send.mockResolvedValueOnce({ ok: false, status: 409, code: "INSUFFICIENT_STOCK", error: "Stok tidak cukup." });
    await screen.submit();
    expect(screen.current).toMatchObject({ uncertain: false, error: { code: "INSUFFICIENT_STOCK" } });
    expect(hasUnsettledTransaction()).toBe(false);
  });

  it("tidak hilang saat pindah halaman dan menahan penutupan jendela", async () => {
    const screen = openScreen();
    send.mockResolvedValueOnce(LOST);
    await screen.submit({ total: 500 });
    screen.close();
    roots = [];

    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
    expect(openScreen().current.uncertain).toBe(true);
  });

  it("tidak terbawa ke pengguna berikutnya", async () => {
    const screen = openScreen();
    send.mockResolvedValueOnce(LOST);
    await screen.submit({ total: 500 });
    signInAs("pengguna-2");
    expect(hasUnsettledTransaction()).toBe(false);
  });
});

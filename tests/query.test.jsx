import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { useQuery } from "../src/hooks/useApp";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const receipt = () => Promise.resolve({ ok: true, data: "struk" });
const apograph = () => Promise.resolve({ ok: true, data: "salinan resep" });

let root;
afterEach(() => act(() => root.unmount()));

describe("useQuery", () => {
  // Mencetak struk lalu langsung membuka salinan resep: struk selesai dicatat setelah dokumennya berganti.
  it.each([false, true])("muat ulang dari isi yang lama tidak menimpa isi yang baru (keepPrevious: %s)", async (keepPrevious) => {
    let query;
    function Probe({ load }) {
      query = useQuery(load, { keepPrevious });
      return null;
    }
    root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Probe load={receipt} />));
    expect(query).toMatchObject({ data: "struk", loading: false });
    const reloadReceipt = query.reload;

    await act(async () => root.render(<Probe load={apograph} />));
    await act(async () => { await reloadReceipt(); });
    expect(query).toMatchObject({ data: "salinan resep", loading: false });

    await act(async () => { await query.reload(); });
    expect(query).toMatchObject({ data: "salinan resep", loading: false });
  });
});

/**
 * Antrean dalam proses untuk pekerjaan berat (ekspor, backup manual): satu per satu, supaya tidak
 * berebut CPU dan memori dengan layanan kasir. Isinya hilang saat server berhenti; baris job yang
 * tertinggal ditandai gagal saat server menyala lagi.
 */
export class JobQueue {
  readonly #onError: (name: string, error: unknown) => void;
  #last: Promise<void> = Promise.resolve();
  #closed = false;

  constructor(onError: (name: string, error: unknown) => void) {
    this.#onError = onError;
  }

  add(name: string, work: () => Promise<void>) {
    this.#last = this.#last.then(async () => {
      if (this.#closed) return;
      try {
        await work();
      } catch (error) {
        this.#onError(name, error);
      }
    });
  }

  /** Selesai setelah semua pekerjaan yang sudah masuk antrean dikerjakan. */
  idle() {
    return this.#last;
  }

  /** Menunggu pekerjaan yang sedang berjalan; yang belum mulai ditinggalkan. */
  async close() {
    this.#closed = true;
    await this.#last;
  }
}

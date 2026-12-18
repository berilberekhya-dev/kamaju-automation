export interface AskOptions { title: string; message: string; ok: string; cancel?: string; danger?: boolean }

/** Themed replacement for window.confirm. Esc and Batal resolve to false. */
export function ask({ title, message, ok, cancel = "Batal", danger }: AskOptions): Promise<boolean> {
  const d = document.createElement("dialog");
  d.className = "ask";
  d.setAttribute("aria-label", title);
  const el = (tag: string, text: string, className = "") => Object.assign(document.createElement(tag), { textContent: text, className });
  const row = el("div", "", "row");
  const no = el("button", cancel, "btn sec") as HTMLButtonElement;
  const yes = el("button", ok, danger ? "btn bad" : "btn") as HTMLButtonElement;
  row.append(no, yes);
  d.append(el("h2", title), el("p", message), row);
  document.body.append(d);
  d.showModal(); // focuses the first button: Batal
  return new Promise((resolve) => {
    // answer from the event itself: the dialog's "close" event can lag by a second in a background tab
    const finish = (answer: boolean) => { d.close(); d.remove(); resolve(answer); };
    no.onclick = () => finish(false);
    yes.onclick = () => finish(true);
    d.oncancel = () => finish(false);
  });
}
